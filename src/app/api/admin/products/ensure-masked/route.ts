import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateShortLink, getProductOfferById, slugify } from "@/lib/shopee";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";
import { buildDirectMaskedProductUrl } from "@/lib/goRedirectResolver";

const NUMERIC_ID_RE = /^\d{5,20}$/;

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const {
      productName,
      price,
      imageUrl,
      affiliateLink,
      productLink,
      itemId,
      shopId,
      siteUrl = DEFAULT_SITE_URL,
    } = body;

    if (!productName || !productName.trim()) {
      return NextResponse.json({ error: "Nome do produto é obrigatório" }, { status: 400 });
    }

    const name = productName.trim();
    const cleanItemId = itemId && NUMERIC_ID_RE.test(String(itemId).trim()) ? String(itemId).trim() : null;
    const cleanShopId = shopId && NUMERIC_ID_RE.test(String(shopId).trim()) ? String(shopId).trim() : null;
    let targetAffiliateLink = (affiliateLink || productLink || "").trim();

    // Garante link direto oficial do produto (nunca URL de busca) quando temos itemId/shopId
    if ((!targetAffiliateLink || targetAffiliateLink.includes("shopee.com.br/search")) && cleanItemId) {
      try {
        const offer = await getProductOfferById(cleanItemId);
        if (offer?.offerLink || offer?.productLink) {
          targetAffiliateLink = offer.offerLink || offer.productLink;
        }
      } catch {}
    }

    if ((!targetAffiliateLink || targetAffiliateLink.includes("shopee.com.br/search")) && cleanShopId && cleanItemId) {
      const directUrl = `https://shopee.com.br/product/${cleanShopId}/${cleanItemId}`;
      try {
        targetAffiliateLink = (await generateShortLink(directUrl)) || directUrl;
      } catch {
        targetAffiliateLink = directUrl;
      }
    }

    // 1. Procurar produto existente
    let existing = null;
    if (cleanItemId) {
      existing = await prisma.product.findUnique({
        where: { itemId: cleanItemId },
      });
    }

    if (!existing) {
      existing = await prisma.product.findFirst({
        where: {
          OR: [
            { name: { equals: name } },
            { name: { contains: name.slice(0, 30) } },
          ],
        },
      });
    }

    // Se já existe no banco
    if (existing) {
      const updateData: Record<string, unknown> = {};
      if (
        targetAffiliateLink &&
        !targetAffiliateLink.includes("shopee.com.br/search") &&
        (!existing.affiliateLink || existing.affiliateLink.includes("shopee.com.br/search"))
      ) {
        updateData.affiliateLink = targetAffiliateLink;
      }
      if (cleanItemId && !existing.itemId) updateData.itemId = cleanItemId;
      if (cleanShopId && !existing.shopId) updateData.shopId = cleanShopId;

      if (Object.keys(updateData).length > 0) {
        await prisma.product.update({
          where: { id: existing.id },
          data: updateData,
        }).catch(() => {});
      }

      const resolvedItemId = existing.itemId || cleanItemId;
      const resolvedShopId = existing.shopId || cleanShopId;
      const maskedUrl = buildDirectMaskedProductUrl({
        siteUrl,
        slug: existing.slug,
        itemId: resolvedItemId,
        shopId: resolvedShopId,
      });

      return NextResponse.json({
        success: true,
        slug: existing.slug,
        maskedUrl,
        directAffiliateLink: targetAffiliateLink || existing.affiliateLink,
        productId: existing.id,
        isNew: false,
      });
    }

    // 2. Se não existe, criar no banco com slug limpo embutindo -i<itemId>
    // Assim /go/<slug> abre o produto exato em produção na Vercel mesmo antes do próximo deploy!
    const defaultCategory =
      (await prisma.category.findFirst({ where: { slug: "casa---eletro" } })) ||
      (await prisma.category.findFirst({ where: { slug: "eletrodomesticos" } })) ||
      (await prisma.category.findFirst());

    if (!defaultCategory) {
      return NextResponse.json({ error: "Nenhuma categoria cadastrada" }, { status: 500 });
    }

    const baseSlug = slugify(name, 34) || "produto";
    const suffix = cleanItemId ? `i${cleanItemId}` : Math.random().toString(36).substring(2, 6);
    let finalSlug = `${baseSlug}-${suffix}`;

    const slugCollision = await prisma.product.findUnique({ where: { slug: finalSlug } });
    if (slugCollision) {
      finalSlug = cleanItemId ? `${baseSlug}-${Date.now().toString(36)}-i${cleanItemId}` : `${baseSlug}-${Date.now().toString(36)}`;
    }

    const finalAffiliateLink =
      targetAffiliateLink ||
      (cleanShopId && cleanItemId
        ? `https://shopee.com.br/product/${cleanShopId}/${cleanItemId}`
        : `https://shopee.com.br/search?keyword=${encodeURIComponent(name)}`);

    const newProduct = await prisma.product.create({
      data: {
        name,
        slug: finalSlug,
        description: `Achadinho verificado com super desconto na Shopee: ${name}. Compre com segurança pelo Achadinhos do Dia!`,
        price: Number(price) || 0,
        affiliateLink: finalAffiliateLink,
        imageUrl: imageUrl || "",
        categoryId: defaultCategory.id,
        itemId: cleanItemId,
        shopId: cleanShopId,
      },
    });

    const maskedUrl = buildDirectMaskedProductUrl({
      siteUrl,
      slug: newProduct.slug,
      itemId: newProduct.itemId,
      shopId: newProduct.shopId,
    });

    return NextResponse.json({
      success: true,
      slug: newProduct.slug,
      maskedUrl,
      directAffiliateLink: newProduct.affiliateLink,
      productId: newProduct.id,
      isNew: true,
    });
  } catch (error: any) {
    console.error("Erro ao assegurar link mascarado:", error);
    return NextResponse.json(
      { error: error.message || "Erro ao gerar link mascarado" },
      { status: 500 }
    );
  }
}
