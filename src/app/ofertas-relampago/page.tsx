import type { Metadata } from "next";
import { loadLiveFlashDeals } from "@/lib/flashDealsService";
import FlashDealsLanding from "@/components/FlashDealsLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ofertas Relâmpago Shopee ao Vivo | Achadinhos do Dia",
  description:
    "Confira os itens em Oferta Relâmpago ao vivo na Shopee com descontos reais, links oficiais verificados e comparação rápida no Mercado Livre.",
  openGraph: {
    title: "Ofertas Relâmpago Shopee ao Vivo | Achadinhos do Dia",
    description:
      "Descontos relâmpago atualizados em tempo real direto da Shopee com compra segura.",
  },
};

export default async function OfertasRelampagoPage() {
  const initialData = await loadLiveFlashDeals({
    categoryId: 0,
    limit: 36,
    sort: "popular",
  });

  return <FlashDealsLanding initialData={initialData} />;
}
