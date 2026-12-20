import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { ShoppingBag, CheckCircle2, ArrowLeft, Star, Flame, ShieldCheck } from "lucide-react";
import { Metadata } from "next";
import PriceCompare from "@/components/PriceCompare";
import ShareButton from "@/components/ShareButton";
import { detectProductCondition } from "@/lib/productCondition";
import { searchProductOffers, type ShopeeProductOffer } from "@/lib/shopee";
import {
  extractKeywordFromLiveSlug,
  extractShopeeItemIdFromSlug,
} from "@/lib/liveProductSlug";

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://achadinhosdodia.com.br").replace(
  /\/$/,
  ""
);

interface ResolvedProductDetail {
  name: string;
  slug: string;
  description: string;
  price: number | null;
  discountRate: number | null;
  imageUrl: string;
  affiliateLink: string;
  sales: number | null;
  ratingStar: number | null;
  priceUpdatedAt: Date | null;
  mlPrice: number | null;
  mlTitle: string | null;
  mlMatchScore: number | null;
  mlAffiliateLink: string | null;
  mlCheckedAt: Date | null;
  mlLink: string | null;
  category: { name: string };
  isLive: boolean;
}

function mapLiveOfferToDetail(node: ShopeeProductOffer, slug: string): ResolvedProductDetail {
  const parsedPrice = parseFloat(node.priceMin || node.price);
  const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null;
  const discountRate =
    node.priceDiscountRate && node.priceDiscountRate > 0
      ? Math.min(99, Math.round(node.priceDiscountRate))
      : null;
  const parsedRating = parseFloat(node.ratingStar);
  const ratingStar = Number.isFinite(parsedRating) && parsedRating > 0 ? parsedRating : null;
  const sales = typeof node.sales === "number" && node.sales > 0 ? node.sales : null;

  const facts: string[] = [];
  if (node.shopName) facts.push(`Vendido por ${node.shopName} na Shopee.`);
  if (ratingStar) facts.push(`Avaliação ${ratingStar.toFixed(1)} de 5 estrelas.`);
  if (sales) facts.push(`${sales.toLocaleString("pt-BR")} unidades vendidas registradas.`);

  return {
    name: node.productName,
    slug,
    description: `${node.productName}. ${facts.join(" ") || "Oferta verificada em tempo real via Shopee Open API."}`.trim(),
    price,
    discountRate,
    imageUrl: node.imageUrl,
    affiliateLink: node.offerLink || node.productLink,
    sales,
    ratingStar,
    priceUpdatedAt: new Date(),
    mlPrice: null,
    mlTitle: null,
    mlMatchScore: null,
    mlAffiliateLink: null,
    mlCheckedAt: null,
    mlLink: null,
    category: { name: node.shopName || "Achadinhos Shopee" },
    isLive: true,
  };
}

const resolveProductDetail = cache(
  async (rawSlug: string, searchQuery?: string): Promise<ResolvedProductDetail | null> => {
    const slug = String(rawSlug || "").trim();
    if (!slug) return null;

    const dbBySlug = await prisma.product.findUnique({
      where: { slug },
      include: { category: true },
    });
    if (dbBySlug) {
      return { ...dbBySlug, isLive: false };
    }

    const itemId = extractShopeeItemIdFromSlug(slug);
    if (!itemId) return null;

    const dbByItemId = await prisma.product.findUnique({
      where: { itemId },
      include: { category: true },
    });
    if (dbByItemId) {
      return { ...dbByItemId, isLive: false };
    }

    // 1. Tenta busca direta por itemId na Shopee Open API
    try {
      const res = await searchProductOffers({ itemId, limit: 1 });
      const node = res.nodes?.[0];
      if (node) {
        return mapLiveOfferToDetail(node, slug);
      }
    } catch (err) {
      console.warn(
        `[ProductPage] Busca por itemId=${itemId} falhou na Shopee API:`,
        err instanceof Error ? err.message : String(err)
      );
    }

    // 2. Fallback por keyword (extraída do ?q= ou do próprio slug) com match exato de itemId
    const keywordCandidates = Array.from(
      new Set(
        [searchQuery?.trim() || "", extractKeywordFromLiveSlug(slug)]
          .map((k) => k.trim())
          .filter((k) => k.length >= 3)
      )
    );

    for (const keyword of keywordCandidates) {
      try {
        const res = await searchProductOffers({ keyword, sortType: 2, limit: 30 });
        const exact = (res.nodes || []).find((n) => String(n.itemId) === itemId);
        if (exact) {
          return mapLiveOfferToDetail(exact, slug);
        }
      } catch (err) {
        console.warn(
          `[ProductPage] Fallback keyword="${keyword}" para itemId=${itemId} falhou:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    return null;
  }
);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await resolveProductDetail(slug);

  if (!product) return { title: "Produto não encontrado" };

  return {
    title: `${product.name} | Achadinhos do Dia`,
    description: product.description,
    openGraph: {
      images: [product.imageUrl],
    },
  };
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ slug }, { q }] = await Promise.all([params, searchParams]);
  const backQuery = typeof q === "string" ? q.trim() : "";
  const product = await resolveProductDetail(slug, backQuery || undefined);

  if (!product) notFound();

  const backHref = backQuery ? `/busca?q=${encodeURIComponent(backQuery)}` : "/";
  const backLabel = backQuery ? `Voltar para "${backQuery}"` : "Voltar para o Início";

  const productUrl = `${SITE_URL}/produto/${encodeURIComponent(product.slug)}`;
  const productJsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: product.imageUrl ? [product.imageUrl] : undefined,
    description: product.description,
    category: product.category.name,
    url: productUrl,
    offers: {
      "@type": "Offer",
      priceCurrency: "BRL",
      ...(product.price && product.price > 0 ? { price: product.price.toFixed(2) } : {}),
      availability: "https://schema.org/InStock",
      url: productUrl,
    },
    ...(product.ratingStar && product.ratingStar > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(product.ratingStar.toFixed(1)),
            bestRating: 5,
            ratingCount: Math.max(1, product.sales ?? 1),
          },
        }
      : {}),
  };

  return (
    <div className="container page-container">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <a href={backHref} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'hsl(var(--muted-foreground))', marginBottom: '2rem', fontWeight: 500 }}>
        <ArrowLeft size={18} /> {backLabel}
      </a>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '2.5rem' }}>
        {/* Gallery Placeholder */}
        <div className="animate-fade-in">
          <div className="glass shadow-premium" style={{ borderRadius: '24px', overflow: 'hidden', backgroundColor: '#f9f9f9', position: 'relative' }}>
            <img src={product.imageUrl} alt={product.name} style={{ width: '100%', aspectRatio: '1/1', objectFit: 'cover' }} />
            {product.discountRate ? (
              <div
                style={{
                  position: 'absolute',
                  top: '16px',
                  right: '16px',
                  backgroundColor: '#ef4444',
                  color: '#fff',
                  padding: '6px 14px',
                  borderRadius: '10px',
                  fontSize: '0.85rem',
                  fontWeight: 900,
                  boxShadow: '0 4px 12px rgba(239,68,68,0.4)',
                }}
              >
                -{product.discountRate}% OFF
              </div>
            ) : null}
          </div>
        </div>

        {/* Content */}
        <div className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <span style={{ backgroundColor: 'rgba(33, 150, 243, 0.1)', color: 'hsl(var(--secondary))', padding: '4px 12px', borderRadius: '100px', fontSize: '0.8rem', fontWeight: 700 }}>
              {product.category.name}
            </span>

            {product.ratingStar ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fef3c7', color: '#b45309', padding: '4px 10px', borderRadius: '100px', fontSize: '0.8rem', fontWeight: 800 }}>
                <Star size={13} fill="#f59e0b" color="#f59e0b" /> {product.ratingStar.toFixed(1)} de avaliação
              </span>
            ) : null}

            {product.sales ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fff7ed', color: '#c2410c', padding: '4px 10px', borderRadius: '100px', fontSize: '0.8rem', fontWeight: 800 }}>
                <Flame size={13} /> {product.sales.toLocaleString('pt-BR')} vendidos
              </span>
            ) : null}
          </div>

          <h1 style={{ fontFamily: 'var(--font-outfit)', fontSize: 'clamp(1.6rem, 5vw, 2.5rem)', fontWeight: 800, marginBottom: '1rem', lineHeight: 1.15 }}>
            {product.name}
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
            <div style={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', padding: '1.5rem', borderRadius: '16px', flex: 1 }}>
              <span style={{ color: 'hsl(var(--muted-foreground))', fontSize: '0.9rem' }}>Melhor oferta hoje:</span>
              <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'hsl(var(--foreground))' }}>
                {product.price ? `R$ ${product.price.toFixed(2).replace('.', ',')}` : "Ver na loja"}
              </div>
              {product.priceUpdatedAt && (
                <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <ShieldCheck size={13} /> Preço verificado via Shopee Open API
                </div>
              )}
            </div>
          </div>

          {(() => {
            const cond = detectProductCondition(product.name);
            if (!cond.label) return null;
            return (
              <div style={{ marginBottom: "1rem" }}>
                <span className={`pc-condition-badge pc-condition-${cond.type}`}>
                  {cond.label}
                </span>
                {cond.warning ? (
                  <p style={{ fontSize: "0.82rem", color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "10px", padding: "0.65rem 0.85rem", marginTop: "0.5rem" }}>
                    {cond.warning}
                  </p>
                ) : null}
              </div>
            );
          })()}

          {product.price && product.price > 0 ? (
            <div style={{ marginBottom: '0.8rem' }}>
              <div style={{ fontWeight: 800, marginBottom: '0.5rem' }}>Compare antes de comprar:</div>
              <PriceCompare
                slug={product.slug}
                origin="product_page"
                shopeePrice={product.price}
                mlPrice={product.mlPrice ?? null}
                mlTitle={product.mlTitle ?? null}
                mlMatchScore={product.mlMatchScore ?? null}
                mlAffiliateLink={product.mlAffiliateLink ?? null}
                mlCheckedAt={product.mlCheckedAt ? product.mlCheckedAt.toISOString() : null}
                mlDirectUrl={product.mlLink || undefined}
                shopeeDirectUrl={product.isLive ? product.affiliateLink : undefined}
                productName={product.name}
                size="large"
              />
            </div>
          ) : (
          <a
            href={product.isLive ? product.affiliateLink : `/go/${product.slug}?origin=product_page`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ width: '100%', padding: '1.4rem', fontSize: '1.15rem', marginBottom: '0.8rem', gap: '12px' }}
          >
            Ver Oferta na Shopee <ShoppingBag size={22} />
          </a>
          )}
          <p style={{ fontSize: '0.8rem', color: 'hsl(var(--muted-foreground))', textAlign: 'center', marginBottom: '2rem' }}>
            🔒 Você será direcionado para a loja oficial do vendedor na Shopee. Pagamento e entrega 100% protegidos pela Garantia Shopee.
          </p>

          <div style={{ borderTop: '1px solid hsl(var(--border))', paddingTop: '2rem' }}>
            <h3 style={{ marginBottom: '1rem', fontWeight: 700 }}>Por que amamos este item?</h3>
            <ul style={{ listStyle: 'none', display: 'grid', gap: '0.75rem' }}>
              <li style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <CheckCircle2 size={20} color="green" /> <span>Custo-benefício imbatível para sua categoria.</span>
              </li>
              <li style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <CheckCircle2 size={20} color="green" /> <span>Qualidade testada e recomendada pela nossa equipe.</span>
              </li>
              <li style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <CheckCircle2 size={20} color="green" /> <span>Ideal para quem busca praticidade no dia a dia.</span>
              </li>
            </ul>
          </div>

          <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem' }}>
            <ShareButton title={product.name} label="Compartilhar" style={{ flex: 1 }} />
          </div>
        </div>
      </div>

      {/* Description Section */}
      <div style={{ marginTop: '6rem', maxWidth: '800px' }}>
        <h2 style={{ fontFamily: 'var(--font-outfit)', fontSize: '2rem', fontWeight: 800, marginBottom: '1.5rem' }}>Descrição Detalhada</h2>
        <p style={{ fontSize: '1.05rem', color: 'hsl(var(--muted-foreground))', lineHeight: 1.7 }}>
          {product.description}
          <br /><br />
          <strong>Transparência e Afiliados:</strong> Selecionamos e recomendamos os melhores achadinhos da internet. Ao comprar por meio de nossos links, podemos receber uma comissão de afiliado oficial sem nenhum acréscimo no valor que você paga. Os preços, cupons e estoques são dinâmicos e definidos pelos lojistas na Shopee.
        </p>
      </div>
    </div>
  );
}
