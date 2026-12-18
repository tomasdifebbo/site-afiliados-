import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { existsSync, statSync } from "fs";
import { join } from "path";
import {
  buildCloudVideoKey,
  buildLongVideoPostingKit,
  buildShortsPostingKit,
  normalizePostingKit,
  type VideoPostingKit,
} from "@/lib/videoPostingKit";
import {
  parseLibraryItemId,
  parseQualityAuditMeta,
  readVideoSidecar,
  resolveLocalVideoDir,
  writeVideoSidecar,
} from "@/lib/videoSidecarStore";
import { isCloudVideoStorageConfigured, publishVideoToCloud } from "@/lib/cloudVideoStorage";

export const maxDuration = 60;

/**
 * POST /api/admin/youtube/library/publish
 * Sobe um vídeo gerado localmente (.mp4 + thumbnail + kit.json) para o Vercel Blob,
 * liberando download e gabarito completo diretamente no site principal (Vercel / Celular).
 */
export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: "O envio de novos arquivos MP4 para a nuvem deve ser disparado a partir do painel local (http://localhost:3000/admin/youtube)." },
      { status: 400 }
    );
  }

  if (!isCloudVideoStorageConfigured()) {
    return NextResponse.json(
      {
        error:
          "Vercel Blob ainda não configurado. No painel da Vercel, abra Storage → Create Database → Blob → Connect ao projeto achadinhos-do-dia, depois rode 'npx vercel env pull .env.local' e reinicie o servidor local.",
        needsBlobSetup: true,
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || "");
    const parsedId = parseLibraryItemId(id);
    const cloudKey = buildCloudVideoKey(id);

    if (!parsedId || parsedId.scope === "cloud" || !cloudKey) {
      return NextResponse.json({ error: "Identificador de vídeo local inválido." }, { status: 400 });
    }

    const dir = resolveLocalVideoDir(parsedId.scope);
    const videoFilePath = join(dir, parsedId.filename);
    if (!existsSync(videoFilePath)) {
      return NextResponse.json({ error: "Arquivo MP4 local não encontrado." }, { status: 404 });
    }

    const stat = statSync(videoFilePath);
    const sidecar = readVideoSidecar(videoFilePath);

    let dbRow: {
      id: string;
      productName: string;
      categoryName: string | null;
      affiliateLink: string | null;
      imageUrl: string | null;
      scriptText: string | null;
      captionText: string | null;
      qualityAudit: string | null;
      createdAt: Date;
    } | null = null;

    if (parsedId.scope === "dark") {
      dbRow = await prisma.darkVideo
        .findFirst({
          where: { videoUrl: `/videos/dark/${parsedId.filename}` },
          orderBy: { createdAt: "desc" },
        })
        .catch(() => null);
    }

    const isShort = parsedId.scope === "dark" || /^shorts-/i.test(parsedId.filename);
    const format: "16:9" | "9:16" = isShort ? "9:16" : "16:9";

    const fallbackTitle =
      dbRow?.productName ||
      sidecar?.title ||
      parsedId.filename
        .replace(/\.mp4$/i, "")
        .replace(/^(studio-|dark-|shorts-)/i, "")
        .replace(/[-_]+/g, " ")
        .trim();

    const fallbackKit = isShort
      ? buildShortsPostingKit({
          productName: fallbackTitle,
          categoryName: dbRow?.categoryName,
          affiliateLink: dbRow?.affiliateLink,
          captionText: dbRow?.captionText,
          scriptText: dbRow?.scriptText,
        })
      : buildLongVideoPostingKit({ title: fallbackTitle });

    const auditMeta = parseQualityAuditMeta(dbRow?.qualityAudit);
    const incomingKit = body?.postingKit as Partial<VideoPostingKit> | undefined;
    const postingKit = normalizePostingKit(
      incomingKit || sidecar?.postingKit || auditMeta.postingKit,
      fallbackKit
    );

    // Localiza thumbnail local (16:9) ou externa (9:16)
    let thumbnailFilePath: string | null = null;
    if (parsedId.scope === "root") {
      const cand1 = join(dir, parsedId.filename.replace(/\.mp4$/i, "-thumb.png"));
      const cand2 = join(dir, `thumb-${parsedId.filename.replace(/-youtube\.mp4$/i, ".png")}`);
      if (existsSync(cand1)) thumbnailFilePath = cand1;
      else if (existsSync(cand2)) thumbnailFilePath = cand2;
    }

    const cloud = await publishVideoToCloud({
      cloudKey,
      id,
      format,
      filename: parsedId.filename,
      title: postingKit.title || fallbackTitle,
      createdAt: (dbRow?.createdAt || stat.mtime).toISOString(),
      videoFilePath,
      thumbnailFilePath,
      thumbnailExternalUrl: dbRow?.imageUrl || null,
      postingKit,
    });

    // Persiste metadados da nuvem no sidecar local e no DarkVideo (se houver)
    writeVideoSidecar(videoFilePath, {
      format,
      filename: parsedId.filename,
      title: postingKit.title || fallbackTitle,
      postingKit,
      cloud,
    });

    if (dbRow) {
      await prisma.darkVideo
        .update({
          where: { id: dbRow.id },
          data: {
            qualityAudit: JSON.stringify({ postingKit, cloud }),
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      id,
      cloud,
      postingKit,
    });
  } catch (err: any) {
    console.error("[library/publish] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Erro ao publicar vídeo na nuvem." },
      { status: 500 }
    );
  }
}
