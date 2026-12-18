import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPublicCouponShops } from "@/lib/couponShopStorage";
import {
  generateCommunityPost,
  type CommunityPostMode,
} from "@/lib/youtubeCommunityPosts";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const mode: CommunityPostMode =
      body?.mode === "stores_showcase" || body?.mode === "flash_deals"
        ? body.mode
        : "poll_products";

    const [productsRaw, shopsRaw] = await Promise.all([
      prisma.product.findMany({
        where: { imageUrl: { not: "" } },
        orderBy:
          mode === "flash_deals"
            ? [{ discountRate: "desc" }, { sales: "desc" }]
            : [{ clicks: { _count: "desc" } }, { sales: "desc" }, { createdAt: "desc" }],
        take: 16,
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          imageUrl: true,
          discountRate: true,
        },
      }),
      listPublicCouponShops().catch(() => []),
    ]);

    // Embaralha levemente quando o usuário pede uma nova variação
    const shuffle = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const randomize = Boolean(body?.randomize);
    const products = randomize ? shuffle(productsRaw).slice(0, 4) : productsRaw.slice(0, 4);
    const shopsWithPhoto = shopsRaw.filter((s) => Boolean(s.featuredProductImage || s.imageUrl));
    const shops = randomize ? shuffle(shopsWithPhoto).slice(0, 4) : shopsWithPhoto.slice(0, 4);

    const post = generateCommunityPost({ mode, products, shops });

    return NextResponse.json({ success: true, post });
  } catch (err: any) {
    console.error("[api/admin/youtube/community-post] error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Erro ao gerar post para a Comunidade do YouTube." },
      { status: 500 }
    );
  }
}
