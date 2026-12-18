import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  generateSlideshowWithInvideo,
  InvideoAspectRatio,
  InvideoCliError,
  InvideoTransitionPreset,
} from "@/lib/invideoSlideshow";

export const maxDuration = 300;

const ALLOWED_TRANSITIONS = new Set<InvideoTransitionPreset>([
  "fade",
  "cross_zoom",
  "slide_settle",
  "light_leak",
]);

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const productName = typeof body?.productName === "string" ? body.productName.trim() : "";
    const rawImages = Array.isArray(body?.imageUrls)
      ? body.imageUrls
      : typeof body?.imageUrl === "string" && body.imageUrl.trim()
        ? [body.imageUrl.trim()]
        : [];

    const imageUrls = rawImages
      .filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
      .map((u: string) => u.trim());

    if (!productName) {
      return NextResponse.json({ error: "Nome do produto é obrigatório." }, { status: 400 });
    }

    if (imageUrls.length === 0) {
      return NextResponse.json(
        { error: "Adicione ao menos uma foto do anúncio para montar os slides no invideo." },
        { status: 400 }
      );
    }

    const aspectRatio: InvideoAspectRatio = body?.aspectRatio === "16:9" ? "16:9" : "9:16";
    const slideDuration = Math.max(1.5, Math.min(6.0, Number(body?.slideDuration) || 2.5));
    const transitionType: InvideoTransitionPreset = ALLOWED_TRANSITIONS.has(body?.transitionType)
      ? body.transitionType
      : "fade";

    const result = await generateSlideshowWithInvideo({
      productName,
      imageUrls,
      aspectRatio,
      slideDuration,
      transitionType,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    if (err instanceof InvideoCliError && err.requiresInvideoAuth) {
      return NextResponse.json(
        {
          error: err.message,
          requiresInvideoAuth: true,
          code: err.code || "not_signed_in",
        },
        { status: 401 }
      );
    }

    console.error("[invideo-slides] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Falha ao criar slideshow no invideo." },
      { status: 500 }
    );
  }
}
