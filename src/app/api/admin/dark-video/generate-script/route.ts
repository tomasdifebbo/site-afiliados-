import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateProductScriptWithGemini } from "@/lib/geminiScriptGenerator";
import { synthesizeVoiceWithGemini } from "@/lib/geminiAudioGenerator";
import { resolveVoiceId } from "@/lib/youtubeVideoConfig";

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const {
      id,
      productName,
      price,
      categoryName,
      apiKey,
      withAudio = true,
      maskedUrl,
      customScriptText,
      voiceId: rawVoiceId,
      isFlashDeal,
      formatType,
      style,
      ratingStar,
      reviewCount,
      sales,
      discountRate,
    } = body;

    const voiceId = resolveVoiceId(rawVoiceId);

    // Modo prévia rápida de áudio para texto já editado pelo operador (16:9 ou 9:16)
    if (typeof customScriptText === "string" && customScriptText.trim()) {
      const narrationAudio = await synthesizeVoiceWithGemini({
        text: customScriptText.trim(),
        voiceId,
        apiKey,
        filenamePrefix: `preview-${voiceId}`,
      });
      if (!narrationAudio) {
        return NextResponse.json(
          { error: "Não foi possível sintetizar a prévia de áudio. Verifique a GEMINI_API_KEY." },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        script: customScriptText.trim(),
        audioUrl: narrationAudio.audioUrl,
        durationEstSeconds: narrationAudio.durationEstSeconds,
        voiceId: narrationAudio.voiceId,
        model: narrationAudio.model,
      });
    }

    let targetProduct = {
      name: productName || "",
      price: price || null,
      categoryName: categoryName || null,
      maskedUrl: maskedUrl || null,
      ratingStar: typeof ratingStar === "number" ? ratingStar : null,
      reviewCount: typeof reviewCount === "number" ? reviewCount : null,
      sales: typeof sales === "number" ? sales : null,
      discountRate: typeof discountRate === "number" ? discountRate : null,
    };

    if (id) {
      const item = await prisma.darkVideo.findUnique({ where: { id } });
      if (item) {
        const linked = item.productId
          ? await prisma.product.findUnique({ where: { id: item.productId } })
          : null;
        targetProduct = {
          name: item.productName,
          price: item.price,
          categoryName: item.categoryName,
          maskedUrl: maskedUrl || (item.affiliateLink?.includes("/go/") ? item.affiliateLink : null),
          ratingStar: linked?.ratingStar ?? targetProduct.ratingStar,
          reviewCount: targetProduct.reviewCount,
          sales: linked?.sales ?? targetProduct.sales,
          discountRate: linked?.discountRate ?? targetProduct.discountRate,
        };
      }
    }

    if (!targetProduct.name) {
      return NextResponse.json({ error: "Nome do produto não informado" }, { status: 400 });
    }

    const result = await generateProductScriptWithGemini({
      name: targetProduct.name,
      price: targetProduct.price,
      categoryName: targetProduct.categoryName,
      maskedUrl: targetProduct.maskedUrl,
      apiKey,
      isFlashDeal: Boolean(isFlashDeal),
      formatType,
      style,
      ratingStar: targetProduct.ratingStar,
      reviewCount: targetProduct.reviewCount,
      sales: targetProduct.sales,
      discountRate: targetProduct.discountRate,
    });

    let narrationAudio: { audioUrl: string; durationEstSeconds: number; voiceId: string; model: string } | null = null;
    if (withAudio && result.script) {
      try {
        narrationAudio = await synthesizeVoiceWithGemini({
          text: result.script,
          voiceId,
          apiKey,
          filenamePrefix: `dark-narracao-${id || "preview"}`,
        });
      } catch (audioErr: any) {
        console.warn("[generate-script] Erro ao gerar áudio Gemini TTS:", audioErr.message);
      }
    }

    if (id) {
      await prisma.darkVideo.update({
        where: { id },
        data: {
          scriptText: result.script,
          captionText: result.caption,
          notes: narrationAudio ? narrationAudio.audioUrl : undefined,
        },
      });
    }

    return NextResponse.json({
      success: true,
      ...result,
      audioUrl: narrationAudio?.audioUrl || null,
      durationEstSeconds: narrationAudio?.durationEstSeconds || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Erro ao gerar roteiro com Gemini" },
      { status: 500 }
    );
  }
}
