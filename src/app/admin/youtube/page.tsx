import { prisma } from "@/lib/prisma";
import { YouTubeScriptGenerator } from "./YouTubeScriptGenerator";
import { getProductByIdWithClicks, normalizeClickDays } from "@/lib/mostClickedProducts";
import { buildDirectMaskedProductUrl } from "@/lib/goRedirectResolver";
import { clampVideoProductCount, DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";

export const dynamic = "force-dynamic";

export interface InitialPipelineProduct {
  productId: string;
  itemId: string;
  shopId: string;
  productName: string;
  price: number;
  imageUrl: string;
  sales: number;
  clicks: number;
  discountRate?: number;
  priceDiscountRate?: number;
  productLink: string;
  offerLink: string;
  videoUrl: string | null;
  slug: string;
  maskedUrl: string;
}

interface PageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return typeof val === "string" ? val : undefined;
}

export default async function YouTubeAdminPage({ searchParams }: PageProps) {
  const sp = searchParams ? await searchParams : {};
  const sectionParam = firstParam(sp.section);
  const sourceParam = firstParam(sp.source);
  const tabParam = firstParam(sp.tab);
  const productIdParam = firstParam(sp.productId)?.trim();
  const queryParam = firstParam(sp.q)?.trim();
  const daysParam = firstParam(sp.days);
  const countParam = firstParam(sp.count);
  const autogenParam = firstParam(sp.autogen) === "1";

  const initialDays = normalizeClickDays(daysParam);
  const initialCount = countParam ? clampVideoProductCount(parseInt(countParam, 10)) : undefined;

  const [posts, categories, selectedRecord] = await Promise.all([
    prisma.post.findMany({
      select: { id: true, title: true, slug: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    productIdParam ? getProductByIdWithClicks(productIdParam, initialDays).catch(() => null) : Promise.resolve(null),
  ]);

  let initialProduct: InitialPipelineProduct | undefined = undefined;
  if (selectedRecord) {
    const maskedUrl = buildDirectMaskedProductUrl({
      siteUrl: DEFAULT_SITE_URL,
      slug: selectedRecord.slug,
      itemId: selectedRecord.itemId,
      shopId: selectedRecord.shopId,
    });
    initialProduct = {
      productId: selectedRecord.id,
      itemId: selectedRecord.itemId || selectedRecord.id,
      shopId: selectedRecord.shopId || "",
      productName: selectedRecord.name,
      price: selectedRecord.price,
      imageUrl: selectedRecord.imageUrl,
      sales: selectedRecord.sales,
      clicks: selectedRecord.clicks,
      discountRate: selectedRecord.discountRate ?? undefined,
      priceDiscountRate: selectedRecord.discountRate ?? undefined,
      productLink: selectedRecord.affiliateLink,
      offerLink: selectedRecord.affiliateLink,
      videoUrl: selectedRecord.videoUrl,
      slug: selectedRecord.slug,
      maskedUrl,
    };
  }

  const initialSection: "pipeline" | "youtube" | "library" =
    initialProduct
      ? "pipeline"
      : sectionParam === "youtube" || sectionParam === "library" || sectionParam === "pipeline"
      ? sectionParam
      : queryParam
      ? "youtube"
      : "pipeline";

  const initialSource =
    sourceParam === "most_clicked"
      ? "most_clicked"
      : sourceParam === "search" || queryParam
      ? "search"
      : undefined;

  return (
    <YouTubeScriptGenerator
      posts={posts}
      categories={categories}
      initialSection={initialSection}
      initialSource={initialSource}
      initialDays={initialDays}
      initialCount={initialCount}
      initialAutogen={autogenParam && sourceParam === "most_clicked"}
      initialPipelineTab={tabParam}
      initialPipelineProduct={initialProduct}
      initialSearchQuery={queryParam}
    />
  );
}
