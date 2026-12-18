import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { spawn } from "child_process";
import { writeFileSync, unlinkSync, existsSync, mkdirSync, readFileSync } from "fs";
import { join, basename } from "path";
import {
  clampVideoProductCount,
  DEFAULT_SITE_URL,
  resolveVoiceId,
  resolveBreathSeconds,
} from "@/lib/youtubeVideoConfig";
import {
  createRenderJob,
  attachCancelHandler,
  getRenderJob,
  updateRenderJobFromLogLine,
  completeRenderJob,
  failRenderJob,
  cancelRenderJob,
  type RenderJobResult,
} from "@/lib/videoRenderJobs";
import { buildCloudVideoKey, buildLongVideoPostingKit, type CloudPublicationInfo } from "@/lib/videoPostingKit";
import { writeVideoSidecar } from "@/lib/videoSidecarStore";
import { isCloudVideoStorageConfigured, publishVideoToCloud } from "@/lib/cloudVideoStorage";

/**
 * GET /api/admin/youtube/generate-video?jobId=...
 * Consulta progresso ao vivo de uma renderização assíncrona em andamento.
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const jobId = req.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ error: "Parâmetro jobId obrigatório." }, { status: 400 });
  }

  const job = getRenderJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job de renderização não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ success: true, job });
}

/**
 * DELETE /api/admin/youtube/generate-video?jobId=...
 * Cancela com segurança uma renderização em andamento.
 */
export async function DELETE(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const jobId = req.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ error: "Parâmetro jobId obrigatório." }, { status: 400 });
  }

  const cancelled = cancelRenderJob(jobId);
  return NextResponse.json({ success: cancelled, jobId });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let tmpInputPath = "";
  try {
    const body = await req.json();
    const {
      postId,
      categoryId,
      siteUrl = DEFAULT_SITE_URL,
      products: clientProducts,
      theme: clientTheme,
      withAudio = true,
      withMusic = true,
      musicVolume = 0.16,
      cutPacing = "snappy",
      showPricesOnCards = true,
      includeSiteShowcase = true,
      siteShowcaseText = null,
      voiceId: rawVoiceId,
      requireAllVideos = false,
      async: runAsync = true,
      productCount: rawProductCount,
      scriptTexts: clientScriptTexts,
      viralTitles: clientViralTitles,
      youtubeDescription: clientYoutubeDescription,
      pinnedComment: clientPinnedComment,
      tags: clientTags,
      fullScript: clientFullScript,
    } = body;

    const requestedCount = clampVideoProductCount(rawProductCount ?? clientProducts?.length);
    const voiceId = resolveVoiceId(rawVoiceId);
    const breathSeconds = resolveBreathSeconds(cutPacing);

    let products = clientProducts || [];
    let categoria = clientTheme || "Achadinhos Shopee";
    let slug = "achadinhos-" + Date.now();

    if (clientTheme) {
      const clean = String(clientTheme)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
      if (clean) slug = clean;
    }

    if (!products.length) {
      if (postId) {
        const post = await prisma.post.findUnique({ where: { id: postId } });
        if (!post) return NextResponse.json({ error: "Post não encontrado" }, { status: 404 });
        categoria = post.title;
        slug = post.slug;
        const slugMatches = [...post.content.matchAll(/href="\/go\/([^"?]+)/g)];
        const slugs = [...new Set(slugMatches.map((m) => m[1]))];
        if (slugs.length > 0) {
          products = await prisma.product.findMany({ where: { slug: { in: slugs } }, include: { category: true }, take: requestedCount });
        }
      } else if (categoryId) {
        const category = await prisma.category.findUnique({ where: { id: categoryId } });
        if (!category) return NextResponse.json({ error: "Categoria não encontrada" }, { status: 404 });
        categoria = category.name;
        slug = category.slug;
        products = await prisma.product.findMany({
          where: { categoryId, ratingStar: { gte: 4 }, price: { gt: 0 } },
          include: { category: true },
          orderBy: { sales: "desc" },
          take: requestedCount,
        });
      } else {
        categoria = "Mais Vendidos";
        slug = `top-${requestedCount}-achadinhos`;
        products = await prisma.product.findMany({
          where: { ratingStar: { gte: 4 }, price: { gt: 0 } },
          include: { category: true },
          orderBy: { sales: "desc" },
          take: requestedCount,
        });
      }
    }

    if (!products || products.length === 0) {
      return NextResponse.json({ error: "Nenhum produto encontrado para compor o vídeo." }, { status: 400 });
    }

    if (process.env.VERCEL) {
      return NextResponse.json(
        {
          error:
            "A renderização de vídeos com FFmpeg e voz humana roda no seu computador local (http://localhost:3000/admin/youtube) para utilizar o processador da sua máquina com performance máxima e custo zero. Aqui na nuvem, você pode gerar roteiros, descrições, títulos e tags livremente!",
        },
        { status: 400 }
      );
    }

    const publicVideosDir = join(process.cwd(), "public", "videos");
    if (!existsSync(publicVideosDir)) mkdirSync(publicVideosDir, { recursive: true });

    const safeSlug = slug.replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase();
    const outFileName = `${safeSlug}.mp4`;
    const outFilePath = join(publicVideosDir, outFileName);

    // Enriquece com vídeos salvos localmente/Shopee no Product ou DarkVideo
    const enrichedProducts = await Promise.all(
      products.slice(0, requestedCount).map(async (p: any, idx: number) => {
        let sellerVideoUrl = p.sellerVideoUrl || p.videoUrl || null;
        let categoryName = p.categoryName || p.category?.name || null;

        if (!sellerVideoUrl) {
          try {
            const dbProd = p.itemId
              ? await prisma.product.findUnique({ where: { itemId: String(p.itemId) }, include: { category: true } })
              : p.id
              ? await prisma.product.findUnique({ where: { id: String(p.id) }, include: { category: true } })
              : p.slug
              ? await prisma.product.findUnique({ where: { slug: String(p.slug) }, include: { category: true } })
              : null;
            if (dbProd) {
              sellerVideoUrl = dbProd.videoUrl || null;
              if (!categoryName && dbProd.category?.name) categoryName = dbProd.category.name;
            }
          } catch {}
        }

        if (!sellerVideoUrl && (p.id || p.name)) {
          try {
            const dv = await prisma.darkVideo.findFirst({
              where: p.id
                ? { OR: [{ productId: String(p.id) }, { productName: p.name }] }
                : { productName: p.name },
              orderBy: { updatedAt: "desc" },
              select: { sellerVideoUrl: true, videoUrl: true, categoryName: true },
            });
            if (dv) {
              sellerVideoUrl = dv.sellerVideoUrl || dv.videoUrl || null;
              if (!categoryName && dv.categoryName) categoryName = dv.categoryName;
            }
          } catch {}
        }

        return {
          name: p.name,
          price: p.price,
          originalPrice: p.originalPrice,
          imageUrl: p.imageUrl,
          sellerVideoUrl,
          videoUrl: p.videoUrl || sellerVideoUrl || null,
          categoryName,
          ratingStar: p.ratingStar || 4.9,
          sales: p.sales || p.sold || 1000,
          discount: p.discount ?? p.discountRate ?? null,
          isChampion: Boolean(p.isChampion || idx === 0),
          hook: p.hook || null,
          shopeeUrl:
            p.shopId && p.itemId
              ? `https://shopee.com.br/product/${p.shopId}/${p.itemId}`
              : p.affiliateLink || p.link || "",
        };
      })
    );

    // Guarda explícita solicitada pelo operador: bloquear render se faltar vídeo real
    if (requireAllVideos) {
      const missingProducts = enrichedProducts
        .map((p, idx) => ({ number: idx + 1, name: p.name, shopeeUrl: p.shopeeUrl, hasVideo: Boolean(p.sellerVideoUrl) }))
        .filter((item) => !item.hasVideo);

      if (missingProducts.length > 0) {
        return NextResponse.json(
          {
            error: `Render bloqueado: ${missingProducts.length} de ${enrichedProducts.length} produto(s) ainda estão sem vídeo real. Extraia em lote, anexe os vídeos faltantes ou desmarque a trava.`,
            missingProducts,
          },
          { status: 400 }
        );
      }
    }

    tmpInputPath = join(process.cwd(), `.tmp_video_input_${Date.now()}.json`);
    writeFileSync(
      tmpInputPath,
      JSON.stringify({
        products: enrichedProducts,
        categoria,
        slug: safeSlug,
        siteUrl,
        canal: "Achadinhos do Dia",
        withAudio,
        withMusic: Boolean(withMusic),
        musicVolume: Number(musicVolume) || 0.16,
        breathSeconds,
        showPricesOnCards: Boolean(showPricesOnCards),
        includeSiteShowcase: Boolean(includeSiteShowcase),
        siteShowcaseText: siteShowcaseText || null,
        voiceId,
        scriptTexts: clientScriptTexts || null,
      }),
      "utf-8"
    );

    const scriptPath = join(process.cwd(), "scripts", ["generate", "video.mjs"].join("_"));

    const buildFinalResult = async (jobIdForProgress?: string): Promise<RenderJobResult> => {
      let meta: any = null;
      const metaPath = `${outFilePath}.meta.json`;
      if (existsSync(metaPath)) {
        try {
          meta = JSON.parse(readFileSync(metaPath, "utf-8"));
          unlinkSync(metaPath);
        } catch {}
      }
      const localThumbPath =
        meta?.thumbnailPath && existsSync(meta.thumbnailPath) ? String(meta.thumbnailPath) : null;
      const thumbnailUrl = localThumbPath ? `/videos/${basename(localThumbPath)}` : null;

      // Salva o gabarito completo (.kit.json) ao lado do MP4 para a Biblioteca de Vídeos e nuvem
      const chapters = Array.isArray(meta?.chapters) ? meta.chapters : [];
      const postingKit = buildLongVideoPostingKit({
        title: categoria,
        viralTitles: Array.isArray(clientViralTitles) ? clientViralTitles : undefined,
        description: typeof clientYoutubeDescription === "string" ? clientYoutubeDescription : undefined,
        pinnedComment: typeof clientPinnedComment === "string" ? clientPinnedComment : undefined,
        tags: Array.isArray(clientTags) ? clientTags : undefined,
        chapters,
        scriptText: typeof clientFullScript === "string" ? clientFullScript : undefined,
        products: enrichedProducts.map((p) => ({
          name: p.name,
          price: p.price,
          link: p.shopeeUrl,
        })),
        siteUrl,
      });

      // Publica automaticamente MP4 + Thumbnail + Gabarito no Site Principal (Vercel Blob)
      let cloud: CloudPublicationInfo | null = null;
      if (isCloudVideoStorageConfigured()) {
        if (jobIdForProgress) {
          updateRenderJobFromLogLine(
            jobIdForProgress,
            "[PROGRESS] 97 | ☁️ Enviando MP4 + Thumbnail + Gabarito para a Biblioteca do Site Principal..."
          );
        }
        try {
          const libId = `root:${outFileName}`;
          const cloudKey = buildCloudVideoKey(libId);
          if (cloudKey) {
            cloud = await publishVideoToCloud({
              cloudKey,
              id: libId,
              format: "16:9",
              filename: outFileName,
              title: postingKit.title,
              createdAt: new Date().toISOString(),
              videoFilePath: outFilePath,
              thumbnailFilePath: localThumbPath,
              postingKit,
            });
          }
        } catch (cloudErr: any) {
          console.warn("[generate-video] Aviso ao publicar na nuvem (salvo localmente):", cloudErr?.message);
        }
      }

      writeVideoSidecar(outFilePath, {
        format: "16:9",
        filename: outFileName,
        title: postingKit.title,
        postingKit,
        cloud,
      });

      return {
        success: true,
        videoUrl: `/videos/${outFileName}`,
        filename: outFileName,
        thumbnailUrl,
        thumbnailFilename: thumbnailUrl ? basename(thumbnailUrl) : null,
        chapters,
        totalDurationFormatted: meta?.totalDurationFormatted || null,
        voiceEngine: meta?.voiceEngine || null,
        productCount: enrichedProducts.length,
        categoria,
        cloudPublished: Boolean(cloud),
        cloudDownloadUrl: cloud?.downloadUrl || null,
      };
    };

    const cleanupTmp = (p: string) => {
      if (p && existsSync(p)) {
        try { unlinkSync(p); } catch {}
      }
    };

    // ── MODO ASSÍNCRONO (Padrão do Painel Pro — sem timeout HTTP + progresso ao vivo) ──
    if (runAsync) {
      const localTmp = tmpInputPath;
      tmpInputPath = ""; // responsabilidade do job em background
      const job = createRenderJob({ categoria, productCount: enrichedProducts.length });

      const proc = spawn(process.execPath, [scriptPath, "--input", localTmp, "--out", outFilePath], {
        cwd: process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
      });

      attachCancelHandler(job.jobId, () => {
        try { proc.kill("SIGTERM"); } catch {}
        cleanupTmp(localTmp);
      });

      let errOutput = "";
      let stdoutBuf = "";

      proc.stdout.on("data", (chunk) => {
        stdoutBuf += chunk.toString();
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() || "";
        for (const line of lines) {
          console.log("[generate-video]", line);
          updateRenderJobFromLogLine(job.jobId, line);
        }
      });

      proc.stderr.on("data", (chunk) => {
        const str = chunk.toString();
        errOutput += str;
        console.error("[generate-video err]", str);
      });

      proc.on("close", async (code) => {
        cleanupTmp(localTmp);
        if (code === 0 && existsSync(outFilePath)) {
          try {
            const finalResult = await buildFinalResult(job.jobId);
            completeRenderJob(job.jobId, finalResult);
          } catch (finalErr: any) {
            failRenderJob(job.jobId, finalErr?.message || "Erro ao finalizar vídeo");
          }
        } else {
          failRenderJob(job.jobId, `Falha ao gerar vídeo (código ${code}): ${errOutput.slice(-300)}`);
        }
      });

      proc.on("error", (err) => {
        cleanupTmp(localTmp);
        failRenderJob(job.jobId, err.message);
      });

      return NextResponse.json({
        success: true,
        async: true,
        jobId: job.jobId,
        job,
      });
    }

    // ── MODO SÍNCRONO (Compatibilidade legada) ──
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(process.execPath, [scriptPath, "--input", tmpInputPath, "--out", outFilePath], {
        cwd: process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
      });

      let errOutput = "";
      proc.stderr.on("data", (d) => { errOutput += d.toString(); });
      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Falha ao gerar vídeo (código ${code}): ${errOutput.slice(-300)}`));
      });
    });

    return NextResponse.json(await buildFinalResult());
  } catch (error: any) {
    console.error("Erro na rota generate-video:", error);
    return NextResponse.json({ error: error.message || "Erro interno ao gerar vídeo" }, { status: 500 });
  } finally {
    if (tmpInputPath && existsSync(tmpInputPath)) {
      try { unlinkSync(tmpInputPath); } catch {}
    }
  }
}
