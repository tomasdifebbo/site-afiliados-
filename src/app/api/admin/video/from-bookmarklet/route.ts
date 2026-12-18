import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const ALLOWED_ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)?shopee\.com\.br$/i;
const ALLOWED_VIDEO_HOSTS = new Set([
  "vod.susercontent.com",
  "cv.shopee.com.br",
  "cvf.shopee.com.br",
  "mms.vod.susercontent.com",
  "down-ws-br.vod.susercontent.com",
]);

function buildCorsHeaders(req: NextRequest): Record<string, string> {
  if (process.env.VERCEL) return {};
  const origin = req.headers.get("origin") || "";
  if (!ALLOWED_ORIGIN_RE.test(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Private-Network": "true",
    Vary: "Origin",
  };
}

function isAllowedShopeeVideoUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (ALLOWED_VIDEO_HOSTS.has(host)) return true;
  return host.endsWith(".vod.susercontent.com");
}

export async function OPTIONS(req: NextRequest) {
  const headers = buildCorsHeaders(req);
  return new NextResponse(null, { status: 204, headers });
}

export async function POST(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req);

  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: "Envio direto do bookmarklet disponível apenas no servidor local." },
      { status: 400 }
    );
  }

  const authError = await requireAdmin(req);
  if (authError) {
    for (const [k, v] of Object.entries(corsHeaders)) {
      authError.headers.set(k, v);
    }
    return authError;
  }

  try {
    const body = await req.json().catch(() => ({}));
    const videoUrl = typeof body?.videoUrl === "string" ? body.videoUrl.trim() : "";
    const itemId = body?.itemId != null ? String(body.itemId).trim() : "";

    if (!videoUrl || !isAllowedShopeeVideoUrl(videoUrl)) {
      return NextResponse.json(
        { error: "URL de vídeo inválida. Apenas links HTTPS oficiais de vídeo da Shopee são permitidos." },
        { status: 400, headers: corsHeaders }
      );
    }

    let updatedProducts = 0;
    if (itemId) {
      const updated = await prisma.product.updateMany({
        where: { itemId },
        data: { videoUrl },
      });
      updatedProducts = updated.count;
    }

    return NextResponse.json(
      {
        success: true,
        videoUrl,
        updatedProducts,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro interno ao salvar vídeo do bookmarklet." },
      { status: 500, headers: corsHeaders }
    );
  }
}
