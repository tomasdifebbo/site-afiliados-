import { NextRequest, NextResponse } from "next/server";
import { fetchProductsForShop } from "@/lib/shopProducts";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  try {
    const { shopId: rawParam } = await context.params;
    const shopId = (rawParam || "").replace(/^shop_/, "").replace(/\D/g, "");
    if (!shopId || shopId.length > 24) {
      return NextResponse.json({ success: false, error: "shopId inválido.", items: [] }, { status: 400 });
    }

    const pageParam = Number(req.nextUrl.searchParams.get("page") || "1");
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "24");
    const page = Number.isFinite(pageParam) && pageParam >= 1 ? Math.min(10, Math.floor(pageParam)) : 1;
    const limit = Number.isFinite(limitParam) && limitParam >= 1 ? Math.min(48, Math.floor(limitParam)) : 24;

    const result = await fetchProductsForShop(shopId, { page, limit });
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    console.error("[api/loja/[shopId]/products] error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Erro ao carregar produtos da loja.", items: [] },
      { status: 500 }
    );
  }
}
