import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { existsSync, readdirSync, statSync, unlinkSync } from "fs";
import { join } from "path";
import {
  buildCloudVideoKey,
  buildLongVideoPostingKit,
  buildShortsPostingKit,
  normalizePostingKit,
  type VideoPostingKit,
} from "@/lib/videoPostingKit";
import {
  deleteVideoSidecar,
  parseLibraryItemId,
  parseQualityAuditMeta,
  readVideoSidecar,
  resolveLocalVideoDir,
  writeVideoSidecar,
} from "@/lib/videoSidecarStore";
import {
  deleteCloudVideo,
  isCloudVideoStorageConfigured,
  listCloudLibraryVideos,
  updateCloudVideoKit,
} from "@/lib/cloudVideoStorage";
import { buildDirectMaskedProductUrl } from "@/lib/goRedirectResolver";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";

export interface LibraryVideoItem {
  id: string;
  cloudKey: string | null;
  format: "16:9" | "9:16";
  filename: string;
  title: string;
  videoUrl: string;
  downloadUrl: string;
  thumbnailUrl: string | null;
  thumbnailDownloadUrl: string | null;
  sizeMB: number;
  createdAt: string;
  dbId?: string;
  isPublishedToCloud: boolean;
  cloudPublishedAt?: string | null;
  source: "local" | "cloud" | "synced";
  postingKit: VideoPostingKit;
}

function humanizeFilename(filename: string): string {
  return filename
    .replace(/\.(mp4|webm|mov)$/i, "")
    .replace(/^(studio-|dark-|shorts-)/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * GET /api/admin/youtube/library
 * Lista todos os vídeos 16:9 e 9:16 (locais + publicados na nuvem Vercel Blob),
 * já com o Gabarito Completo de Postagem (Título, Comentário Fixado, Descrição, Tags e Links).
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const isCloudRuntime = Boolean(process.env.VERCEL);
  const cloudStorageConfigured = isCloudVideoStorageConfigured();

  try {
    const items: LibraryVideoItem[] = [];
    const seenCloudKeys = new Set<string>();

    // Carrega vídeos publicados no Vercel Blob (disponíveis tanto no site principal quanto no local)
    const cloudManifests = cloudStorageConfigured ? await listCloudLibraryVideos() : [];
    const cloudByKey = new Map(cloudManifests.map((m) => [m.cloudKey, m]));

    // No servidor local (ou se houver arquivos estáticos), lê public/videos e public/videos/dark
    const videosRoot = resolveLocalVideoDir("root");
    const darkRoot = resolveLocalVideoDir("dark");

    if (existsSync(videosRoot)) {
      const files = readdirSync(videosRoot).filter((f) => /\.mp4$/i.test(f));
      for (const file of files) {
        const fullPath = join(videosRoot, file);
        const stat = statSync(fullPath);
        if (!stat.isFile()) continue;

        const thumbCandidate1 = file.replace(/\.mp4$/i, "-thumb.png");
        const thumbCandidate2 = `thumb-${file.replace(/-youtube\.mp4$/i, ".png")}`;
        const thumbFile = existsSync(join(videosRoot, thumbCandidate1))
          ? thumbCandidate1
          : existsSync(join(videosRoot, thumbCandidate2))
          ? thumbCandidate2
          : null;

        const id = `root:${file}`;
        const cloudKey = buildCloudVideoKey(id);
        const cloudMatch = cloudKey ? cloudByKey.get(cloudKey) : undefined;
        if (cloudKey && cloudMatch) seenCloudKeys.add(cloudKey);

        const isShortName = /^shorts-/i.test(file);
        const format: "16:9" | "9:16" = isShortName ? "9:16" : "16:9";
        const sidecar = readVideoSidecar(fullPath);
        const baseTitle = sidecar?.title || cloudMatch?.title || humanizeFilename(file);

        const fallbackKit = isShortName
          ? buildShortsPostingKit({ productName: baseTitle })
          : buildLongVideoPostingKit({ title: baseTitle });

        const postingKit = normalizePostingKit(
          cloudMatch?.postingKit || sidecar?.postingKit,
          fallbackKit
        );

        const localVideoUrl = `/videos/${file}`;
        const localThumbUrl = thumbFile ? `/videos/${thumbFile}` : null;

        items.push({
          id,
          cloudKey,
          format,
          filename: file,
          title: postingKit.title || baseTitle,
          videoUrl: isCloudRuntime && cloudMatch ? cloudMatch.videoUrl : localVideoUrl,
          downloadUrl: isCloudRuntime && cloudMatch ? cloudMatch.downloadUrl : localVideoUrl,
          thumbnailUrl: isCloudRuntime && cloudMatch ? cloudMatch.thumbnailUrl : localThumbUrl,
          thumbnailDownloadUrl:
            isCloudRuntime && cloudMatch ? cloudMatch.thumbnailDownloadUrl : localThumbUrl,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
          createdAt: stat.mtime.toISOString(),
          isPublishedToCloud: Boolean(cloudMatch),
          cloudPublishedAt: cloudMatch?.publishedAt || null,
          source: cloudMatch ? "synced" : "local",
          postingKit,
        });
      }
    }

    // Vídeos Verticais 9:16 em public/videos/dark/*.mp4 enriquecidos com DarkVideo + Sidecar + Nuvem
    const dbDarkVideos = await prisma.darkVideo
      .findMany({
        where: { videoUrl: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 150,
        select: {
          id: true,
          productName: true,
          categoryName: true,
          affiliateLink: true,
          videoUrl: true,
          imageUrl: true,
          scriptText: true,
          captionText: true,
          qualityAudit: true,
          createdAt: true,
        },
      })
      .catch(() => []);

    const dbByUrl = new Map(dbDarkVideos.map((d) => [d.videoUrl, d]));

    // Busca em lote os slugs /go/<slug> para enriquecer links antigos com itemId/shopId exatos
    const goSlugs = Array.from(
      new Set(
        dbDarkVideos
          .map((d) => d.affiliateLink?.match(/\/go\/([^/?#]+)/)?.[1])
          .filter((s): s is string => Boolean(s))
      )
    );
    const matchedProducts =
      goSlugs.length > 0
        ? await prisma.product
            .findMany({
              where: { slug: { in: goSlugs } },
              select: { slug: true, itemId: true, shopId: true, affiliateLink: true },
            })
            .catch(() => [])
        : [];
    const productBySlug = new Map(matchedProducts.map((p) => [p.slug, p]));

    if (existsSync(darkRoot)) {
      const darkFiles = readdirSync(darkRoot).filter((f) => /\.mp4$/i.test(f));
      for (const file of darkFiles) {
        const fullPath = join(darkRoot, file);
        const stat = statSync(fullPath);
        if (!stat.isFile()) continue;

        const localUrl = `/videos/dark/${file}`;
        const id = `dark:${file}`;
        const cloudKey = buildCloudVideoKey(id);
        const cloudMatch = cloudKey ? cloudByKey.get(cloudKey) : undefined;
        if (cloudKey && cloudMatch) seenCloudKeys.add(cloudKey);

        const dbRow = dbByUrl.get(localUrl);
        const sidecar = readVideoSidecar(fullPath);
        const auditMeta = parseQualityAuditMeta(dbRow?.qualityAudit);

        let enrichedAffiliateLink = dbRow?.affiliateLink || null;
        const goSlug = enrichedAffiliateLink?.match(/\/go\/([^/?#]+)/)?.[1];
        if (goSlug && productBySlug.has(goSlug)) {
          const prod = productBySlug.get(goSlug)!;
          enrichedAffiliateLink = buildDirectMaskedProductUrl({
            siteUrl: DEFAULT_SITE_URL,
            slug: prod.slug,
            itemId: prod.itemId,
            shopId: prod.shopId,
          });
        }

        const baseTitle = dbRow?.productName || sidecar?.title || cloudMatch?.title || humanizeFilename(file);
        const fallbackKit = buildShortsPostingKit({
          productName: baseTitle,
          categoryName: dbRow?.categoryName,
          affiliateLink: enrichedAffiliateLink,
          captionText: dbRow?.captionText,
          scriptText: dbRow?.scriptText,
        });

        const postingKit = normalizePostingKit(
          cloudMatch?.postingKit || sidecar?.postingKit || auditMeta.postingKit,
          fallbackKit
        );

        items.push({
          id,
          cloudKey,
          format: "9:16",
          filename: file,
          title: baseTitle,
          videoUrl: isCloudRuntime && cloudMatch ? cloudMatch.videoUrl : localUrl,
          downloadUrl: isCloudRuntime && cloudMatch ? cloudMatch.downloadUrl : localUrl,
          thumbnailUrl: cloudMatch?.thumbnailUrl || dbRow?.imageUrl || null,
          thumbnailDownloadUrl: cloudMatch?.thumbnailDownloadUrl || dbRow?.imageUrl || null,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
          createdAt: dbRow?.createdAt ? dbRow.createdAt.toISOString() : stat.mtime.toISOString(),
          dbId: dbRow?.id,
          isPublishedToCloud: Boolean(cloudMatch),
          cloudPublishedAt: cloudMatch?.publishedAt || null,
          source: cloudMatch ? "synced" : "local",
          postingKit,
        });
      }
    }

    // Inclui todos os vídeos publicados no Vercel Blob que não existem localmente (caso principal do site na Vercel!)
    for (const cm of cloudManifests) {
      if (seenCloudKeys.has(cm.cloudKey)) continue;
      const fallbackKit =
        cm.format === "9:16"
          ? buildShortsPostingKit({ productName: cm.title })
          : buildLongVideoPostingKit({ title: cm.title });

      items.push({
        id: `cloud:${cm.cloudKey}`,
        cloudKey: cm.cloudKey,
        format: cm.format,
        filename: cm.filename,
        title: cm.title,
        videoUrl: cm.videoUrl,
        downloadUrl: cm.downloadUrl,
        thumbnailUrl: cm.thumbnailUrl,
        thumbnailDownloadUrl: cm.thumbnailDownloadUrl,
        sizeMB: cm.sizeMB,
        createdAt: cm.createdAt || cm.publishedAt,
        isPublishedToCloud: true,
        cloudPublishedAt: cm.publishedAt,
        source: "cloud",
        postingKit: normalizePostingKit(cm.postingKit, fallbackKit),
      });
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const long16x9 = items.filter((i) => i.format === "16:9").length;
    const shorts9x16 = items.filter((i) => i.format === "9:16").length;
    const cloudCount = items.filter((i) => i.isPublishedToCloud).length;

    return NextResponse.json({
      success: true,
      items,
      counts: {
        all: items.length,
        long16x9,
        shorts9x16,
        cloud: cloudCount,
      },
      cloudStorageConfigured,
      isCloudRuntime,
    });
  } catch (err: any) {
    console.error("[library GET] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao listar biblioteca" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/youtube/library
 * Salva edições feitas pelo operador no Gabarito de Postagem (título, comentário fixado, descrição, tags).
 * Persiste no sidecar local, no DarkVideo (quando houver) e sincroniza com o Vercel Blob se estiver na nuvem.
 */
export async function PATCH(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const id = String(body?.id || "");
    const rawKit = body?.postingKit as Partial<VideoPostingKit> | undefined;
    const dbId = body?.dbId ? String(body.dbId) : undefined;
    const parsed = parseLibraryItemId(id);

    if (!parsed || !rawKit) {
      return NextResponse.json({ error: "Dados inválidos para atualizar gabarito." }, { status: 400 });
    }

    const fallback =
      body?.format === "16:9"
        ? buildLongVideoPostingKit({ title: rawKit.title || parsed.filename })
        : buildShortsPostingKit({ productName: rawKit.title || parsed.filename });

    const normalized = normalizePostingKit(rawKit, fallback);
    const cloudKey = parsed.scope === "cloud" ? parsed.filename : buildCloudVideoKey(id);

    // 1. Atualiza arquivo local .kit.json (quando não estiver na Vercel)
    if (!process.env.VERCEL && parsed.scope !== "cloud") {
      const dir = resolveLocalVideoDir(parsed.scope);
      const videoPath = join(dir, parsed.filename);
      const existing = readVideoSidecar(videoPath);
      const format: "16:9" | "9:16" =
        existing?.format || (parsed.scope === "dark" || /^shorts-/i.test(parsed.filename) ? "9:16" : "16:9");

      writeVideoSidecar(videoPath, {
        format,
        filename: parsed.filename,
        title: normalized.title,
        postingKit: normalized,
        cloud: existing?.cloud || null,
      });
    }

    // 2. Atualiza registro DarkVideo no banco (quando local e vinculado)
    if (!process.env.VERCEL && dbId) {
      const currentRow = await prisma.darkVideo.findUnique({ where: { id: dbId } }).catch(() => null);
      if (currentRow) {
        const meta = parseQualityAuditMeta(currentRow.qualityAudit);
        await prisma.darkVideo
          .update({
            where: { id: dbId },
            data: {
              captionText: normalized.description,
              affiliateLink: normalized.maskedLink || currentRow.affiliateLink,
              qualityAudit: JSON.stringify({ postingKit: normalized, cloud: meta.cloud || null }),
            },
          })
          .catch(() => {});
      }
    }

    // 3. Atualiza kit.json na nuvem (Vercel Blob) se estiver publicado
    let cloudUpdated = false;
    if (cloudKey && isCloudVideoStorageConfigured()) {
      const res = await updateCloudVideoKit(cloudKey, normalized).catch(() => null);
      cloudUpdated = Boolean(res);
    }

    return NextResponse.json({
      success: true,
      id,
      postingKit: normalized,
      cloudUpdated,
    });
  } catch (err: any) {
    console.error("[library PATCH] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao salvar gabarito." }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/youtube/library
 * Remove com segurança (proteção contra path traversal) um vídeo local e/ou sua cópia na nuvem.
 */
export async function DELETE(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const id = String(body?.id || "");
    const cloudOnly = Boolean(body?.cloudOnly);
    const parsed = parseLibraryItemId(id);

    if (!parsed) {
      return NextResponse.json({ error: "Identificador de vídeo inválido." }, { status: 400 });
    }

    const cloudKey = parsed.scope === "cloud" ? parsed.filename : buildCloudVideoKey(id);

    // Excluir da nuvem (funciona tanto no site principal quanto no PC local)
    if (cloudKey && isCloudVideoStorageConfigured()) {
      await deleteCloudVideo(cloudKey);
    }

    if (parsed.scope === "cloud" || cloudOnly) {
      // Se só tirou da nuvem no PC local, limpa a referência `cloud` no sidecar local
      if (!process.env.VERCEL && parsed.scope !== "cloud") {
        const dir = resolveLocalVideoDir(parsed.scope);
        const videoPath = join(dir, parsed.filename);
        const existing = readVideoSidecar(videoPath);
        if (existing) {
          writeVideoSidecar(videoPath, { ...existing, cloud: null });
        }
      }
      return NextResponse.json({ success: true, deleted: id, cloudOnly: true });
    }

    if (process.env.VERCEL) {
      return NextResponse.json(
        { error: "Arquivos locais só podem ser apagados no servidor local. Vídeos da nuvem podem ser removidos normalmente." },
        { status: 400 }
      );
    }

    const dir = resolveLocalVideoDir(parsed.scope);
    const targetPath = join(dir, parsed.filename);

    if (existsSync(targetPath)) {
      unlinkSync(targetPath);
    }
    deleteVideoSidecar(targetPath);

    if (parsed.scope === "root") {
      const thumbPath = join(dir, parsed.filename.replace(/\.mp4$/i, "-thumb.png"));
      if (existsSync(thumbPath)) {
        try { unlinkSync(thumbPath); } catch {}
      }
    }

    if (body?.dbId) {
      await prisma.darkVideo.delete({ where: { id: String(body.dbId) } }).catch(() => {});
    }

    return NextResponse.json({ success: true, deleted: id });
  } catch (err: any) {
    console.error("[library DELETE] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao excluir vídeo" }, { status: 500 });
  }
}
