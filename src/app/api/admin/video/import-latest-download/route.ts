import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  importDownloadVideoToUploads,
  listRecentDownloadVideos,
  resolveDownloadsDir,
} from "@/lib/localDownloadsVideo";

export const dynamic = "force-dynamic";

function localOnlyGuard(): NextResponse | null {
  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: "A importação da pasta Downloads funciona apenas no servidor local." },
      { status: 400 }
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const vercelErr = localOnlyGuard();
  if (vercelErr) return vercelErr;

  try {
    const { searchParams } = new URL(req.url);
    const maxAgeRaw = Number(searchParams.get("maxAgeMinutes") || "120");
    const maxAgeMinutes = Number.isFinite(maxAgeRaw) ? maxAgeRaw : 120;
    const downloadsDir = resolveDownloadsDir();
    const files = listRecentDownloadVideos(downloadsDir, { maxAgeMinutes, limit: 5 }).map(
      ({ fileName, sizeBytes, modifiedAt }) => ({ fileName, sizeBytes, modifiedAt })
    );
    return NextResponse.json({ success: true, files });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Falha ao listar vídeos recentes dos Downloads." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const vercelErr = localOnlyGuard();
  if (vercelErr) return vercelErr;

  try {
    const body = await req.json().catch(() => ({}));
    const fileName = typeof body?.fileName === "string" ? body.fileName : undefined;
    const maxAgeRaw = Number(body?.maxAgeMinutes ?? 120);
    const maxAgeMinutes = Number.isFinite(maxAgeRaw) ? maxAgeRaw : 120;
    const productId = typeof body?.productId === "string" ? body.productId.trim() : "";
    const darkVideoId = typeof body?.darkVideoId === "string" ? body.darkVideoId.trim() : "";

    const downloadsDir = resolveDownloadsDir();
    const uploadDir = path.join(process.cwd(), "public", "uploads", "videos");
    const imported = importDownloadVideoToUploads({
      downloadsDir,
      uploadDir,
      fileName,
      maxAgeMinutes,
    });

    if (productId) {
      await prisma.product
        .update({
          where: { id: productId },
          data: { videoUrl: imported.videoUrl },
        })
        .catch(() => null);
    }

    if (darkVideoId) {
      await prisma.darkVideo
        .update({
          where: { id: darkVideoId },
          data: { sellerVideoUrl: imported.videoUrl },
        })
        .catch(() => null);
    }

    return NextResponse.json({
      success: true,
      ...imported,
    });
  } catch (err: any) {
    const message = err?.message || "Falha ao importar vídeo da pasta Downloads.";
    const isClientError = /inválid|permitid|encontrad|recente/i.test(message);
    return NextResponse.json({ error: message }, { status: isClientError ? 400 : 500 });
  }
}
