import { resolveCouponAffiliateLink } from "./couponExtractor";
import type { CouponInput } from "./coupons";

export interface SyncOfficialCouponsResult {
  coupons: CouponInput[];
  officialPagesCount: number;
  warnings: string[];
}

/**
 * Gera os links oficiais verificados de cupons da Shopee Brasil e Mercado Livre
 * usando as URLs ativas corretas (/m/cupons-diarios, /m/frete-gratis, /m/cupons e /ofertas)
 * já assinadas com seu link oficial de afiliado.
 *
 * Obs.: Lojas individuais com cupom e link de afiliado por loja ficam na página dedicada /lojas-com-cupom.
 */
export async function buildOfficialApiCoupons(): Promise<SyncOfficialCouponsResult> {
  const warnings: string[] = [];

  const officialPages = [
    {
      store: "shopee" as const,
      title: "Cupons Diários Shopee — Resgate os Descontos de Hoje",
      discountLabel: "Cupons Diários",
      minSpend: "Vários cupons ativos hoje",
      category: "Geral",
      rules: "Abra a página oficial de Cupons Diários da Shopee, clique em Resgatar e aplique no carrinho.",
      url: "https://shopee.com.br/m/cupons-diarios",
      isFeatured: true,
    },
    {
      store: "shopee" as const,
      title: "Cupons de Frete Grátis Shopee no App e Site",
      discountLabel: "Frete Grátis",
      minSpend: "A partir de R$ 10 ou R$ 19",
      category: "Frete Grátis",
      rules: "Resgate seus cupons oficiais de Frete Grátis e combine com cupons de loja no checkout.",
      url: "https://shopee.com.br/m/frete-gratis",
      isFeatured: true,
    },
    {
      store: "shopee" as const,
      title: "Central Oficial de Cupons Shopee (Relâmpago & App)",
      discountLabel: "Central Cupons",
      minSpend: "Cupons acumuláveis",
      category: "Geral",
      rules: "Confira cupons extras de campanhas especiais, primeiro pedido e datas duplas na Shopee.",
      url: "https://shopee.com.br/m/cupons",
      isFeatured: false,
    },
    {
      store: "mercadolivre" as const,
      title: "Ofertas e Cupons Ativos Hoje no Mercado Livre",
      discountLabel: "Ofertas ML",
      minSpend: "Entrega Full & descontos",
      category: "Geral",
      rules: "Veja ofertas com cupom aplicado e promoções do dia direto no Mercado Livre com seu desconto.",
      url: "https://www.mercadolivre.com.br/ofertas",
      isFeatured: true,
    },
  ];

  const coupons: CouponInput[] = await Promise.all(
    officialPages.map(async (page) => {
      const affiliateUrl = await resolveCouponAffiliateLink(page.store, page.url);
      return {
        code: null,
        store: page.store,
        title: page.title,
        discountLabel: page.discountLabel,
        minSpend: page.minSpend,
        category: page.category,
        rules: page.rules,
        originalUrl: page.url,
        affiliateUrl,
        expiresAt: null,
        source: "shopee_api" as const,
        isFeatured: page.isFeatured,
        active: true,
      };
    })
  );

  return {
    coupons,
    officialPagesCount: coupons.length,
    warnings,
  };
}
