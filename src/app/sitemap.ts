import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { listPublicCouponShops } from "@/lib/couponShopStorage";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://achadinhosdodia.com.br").replace(
  /\/$/,
  ""
);

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${SITE_URL}/lojas-com-cupom`, lastModified: now, changeFrequency: "daily", priority: 0.95 },
    { url: `${SITE_URL}/ofertas-relampago`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/categorias`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/blog`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/sobre`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/privacidade`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/termos`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  try {
    const [products, categories, posts, couponShops] = await Promise.all([
      prisma.product.findMany({ select: { slug: true, updatedAt: true } }),
      prisma.category.findMany({ select: { slug: true, updatedAt: true } }),
      prisma.post.findMany({ select: { slug: true, updatedAt: true } }),
      listPublicCouponShops().catch(() => []),
    ]);

    const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
      url: `${SITE_URL}/produto/${encodeURIComponent(product.slug)}`,
      lastModified: product.updatedAt,
      changeFrequency: "daily",
      priority: 0.9,
    }));

    const categoryEntries: MetadataRoute.Sitemap = categories.map((category) => ({
      url: `${SITE_URL}/categoria/${encodeURIComponent(category.slug)}`,
      lastModified: category.updatedAt,
      changeFrequency: "daily",
      priority: 0.7,
    }));

    const postEntries: MetadataRoute.Sitemap = posts.map((post) => ({
      url: `${SITE_URL}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.updatedAt,
      changeFrequency: "weekly",
      priority: 0.75,
    }));

    const shopEntries: MetadataRoute.Sitemap = couponShops.map((shop) => ({
      url: `${SITE_URL}/loja/${encodeURIComponent(shop.shopId)}`,
      lastModified: new Date(shop.updatedAt || now),
      changeFrequency: "daily",
      priority: 0.85,
    }));

    return [...staticEntries, ...shopEntries, ...categoryEntries, ...productEntries, ...postEntries];
  } catch (error) {
    console.warn("[sitemap] Falha ao consultar banco de dados, retornando rotas estáticas:", error);
    return staticEntries;
  }
}
