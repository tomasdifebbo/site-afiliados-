"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Store,
  RefreshCw,
  Search,
  Star,
  Power,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Plus,
  Loader2,
  Save,
  Sparkles,
} from "lucide-react";
import type { CouponShopInput, CouponShopItem } from "@/lib/couponShops";
import {
  decodeShopImportHash,
  getShopeeShopCouponBookmarkletCode,
} from "@/lib/shopeeShopCouponBookmarklet";
import { safeResponseJson } from "@/lib/safeJson";

interface CouponShopsAdminTabProps {
  initialShops: CouponShopItem[];
  onToast: (msg: string) => void;
}

export function CouponShopsAdminTab({ initialShops, onToast }: CouponShopsAdminTabProps) {
  const [shops, setShops] = useState<CouponShopItem[]>(initialShops);
  const [syncing, setSyncing] = useState(false);
  const [apiQuery, setApiQuery] = useState("");
  const [searchingApi, setSearchingApi] = useState(false);
  const [apiResults, setApiResults] = useState<CouponShopInput[]>([]);
  const [addingShopId, setAddingShopId] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const shopBmRef = useRef<HTMLAnchorElement | null>(null);

  const shopBookmarklet = useMemo(() => getShopeeShopCouponBookmarkletCode(), []);

  useEffect(() => {
    if (shopBmRef.current) {
      shopBmRef.current.setAttribute("href", shopBookmarklet);
    }
  }, [shopBookmarklet]);

  const refreshShops = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/coupon-shops", { cache: "no-store" });
      const data = await safeResponseJson(res);
      if (res.ok && data?.success && Array.isArray(data.shops)) {
        setShops(data.shops);
      }
    } catch {
      // mantém lista atual
    }
  }, []);

  // Auto-importa loja capturada pelo Bookmarklet 1-Clique (#shop=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload = decodeShopImportHash(window.location.hash);
    if (!payload) return;

    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    (async () => {
      try {
        const res = await fetch("/api/admin/coupon-shops", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            isFeatured: true,
          }),
        });
        const data = await safeResponseJson(res);
        if (res.ok && data?.success) {
          await refreshShops();
          onToast(`🏪 Loja "${payload.shopName}" publicada em /lojas-com-cupom com seu link de afiliado!`);
        } else {
          onToast(`⚠️ ${data?.error || "Não foi possível salvar a loja capturada."}`);
        }
      } catch (err: any) {
        onToast(`⚠️ ${err?.message || "Erro ao importar loja."}`);
      }
    })();
  }, [refreshShops, onToast]);

  const handleSyncOfficial = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/admin/coupon-shops/sync", { method: "POST" });
      const data = await safeResponseJson(res);
      if (!res.ok || !data?.success) {
        onToast(`⚠️ ${data?.error || "Falha ao sincronizar lojas oficiais."}`);
        return;
      }
      await refreshShops();
      onToast(
        `✅ Lojas sincronizadas! ${data.addedCount} nova(s) e ${data.updatedCount} atualizada(s) em /lojas-com-cupom.`
      );
    } catch (err: any) {
      onToast(`⚠️ ${err?.message || "Erro ao sincronizar lojas."}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleSearchShopeeApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiQuery.trim()) return;
    setSearchingApi(true);
    try {
      const res = await fetch(
        `/api/admin/coupon-shops?search=${encodeURIComponent(apiQuery.trim())}`,
        { cache: "no-store" }
      );
      const data = await safeResponseJson(res);
      if (res.ok && data?.success && Array.isArray(data.results)) {
        setApiResults(data.results);
        if (data.results.length === 0) {
          onToast(`Nenhuma loja encontrada na API da Shopee para "${apiQuery.trim()}".`);
        }
      }
    } finally {
      setSearchingApi(false);
    }
  };

  const handleAddFromSearch = async (shop: CouponShopInput) => {
    const sid = String(shop.shopId);
    setAddingShopId(sid);
    try {
      const res = await fetch("/api/admin/coupon-shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...shop, isFeatured: true }),
      });
      const data = await safeResponseJson(res);
      if (res.ok && data?.success) {
        await refreshShops();
        onToast(`✅ Loja "${shop.shopName}" adicionada com link de afiliado oficial!`);
      }
    } finally {
      setAddingShopId(null);
    }
  };

  const handlePatchShop = async (shopId: string, patch: Partial<CouponShopItem>) => {
    setBusyId(shopId);
    try {
      const res = await fetch(`/api/admin/coupon-shops/${encodeURIComponent(shopId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await safeResponseJson(res);
      if (res.ok && data?.success && data.shop) {
        setShops((prev) => prev.map((s) => (s.shopId === shopId ? data.shop : s)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveInlineEdit = async (shopId: string) => {
    await handlePatchShop(shopId, {
      couponCode: editCode.trim() ? editCode.trim().toUpperCase() : null,
      voucherSummary: editSummary.trim() || undefined,
    });
    setEditingId(null);
    onToast("✅ Código e descrição de cupom da loja atualizados!");
  };

  const handleDeleteShop = async (shopId: string) => {
    setBusyId(shopId);
    try {
      const res = await fetch(`/api/admin/coupon-shops/${encodeURIComponent(shopId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setShops((prev) => prev.filter((s) => s.shopId !== shopId));
        onToast("🗑️ Loja removida.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredShops = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter(
      (s) =>
        s.shopName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.couponCode || "").toLowerCase().includes(q)
    );
  }, [shops, filterText]);

  return (
    <div>
      {/* Ações principais em 2 colunas */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1rem",
          marginBottom: "1.25rem",
        }}
      >
        {/* Sync Lojas Oficiais Shopee Mall */}
        <section
          style={{
            background: "#fff",
            borderRadius: "18px",
            padding: "1.25rem",
            border: "1px solid rgba(15, 23, 42, 0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.05rem", fontWeight: 800, color: "#0f172a", margin: 0 }}>
              🔄 Sincronizar Lojas Oficiais Shopee Mall
            </h2>
            <Link
              href="/lojas-com-cupom"
              target="_blank"
              style={{ fontSize: "0.76rem", fontWeight: 800, color: "#ee4d2d", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "3px" }}
            >
              Abrir página <ExternalLink size={12} />
            </Link>
          </div>
          <p style={{ fontSize: "0.8rem", color: "#64748b", margin: "0 0 12px", lineHeight: 1.5 }}>
            Puxa automaticamente lojas oficiais <strong>Shopee Mall</strong> e <strong>Lojas Indicadas</strong> (nota ≥ 4.7★) com <strong>comissão extra (10%–36%)</strong> e link de afiliado oficial por loja (`offerLink`).
          </p>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncOfficial}
            style={{
              width: "100%",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "10px 14px",
              borderRadius: "12px",
              border: "none",
              background: "linear-gradient(135deg, #ee4d2d 0%, #ff7a00 100%)",
              color: "#fff",
              fontWeight: 800,
              fontSize: "0.85rem",
              cursor: syncing ? "not-allowed" : "pointer",
            }}
          >
            {syncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            {syncing ? "Sincronizando marcas oficiais..." : "Sincronizar Lojas Oficiais com Link Afiliado"}
          </button>
        </section>

        {/* Bookmarklet 1-Clique para página de loja Shopee */}
        <section
          style={{
            background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
            color: "#f8fafc",
            borderRadius: "18px",
            padding: "1.25rem",
            border: "1px solid rgba(255, 90, 31, 0.35)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
            <Sparkles size={16} color="#fb923c" />
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.02rem", fontWeight: 800, margin: 0 }}>
              🏪 Botão 1-Clique na Página da Loja Shopee
            </h2>
          </div>
          <p style={{ fontSize: "0.79rem", color: "#cbd5e1", margin: "0 0 12px", lineHeight: 1.48 }}>
            Arraste para os favoritos. Ao abrir qualquer loja da Shopee no Chrome e ver cupons ativos (ex.: <em>R$ 20 OFF</em>, <em>15% OFF</em>), clique nele para capturar os cupons reais da loja e gerar seu link afiliado na hora!
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <a
              ref={shopBmRef}
              href="#arraste-para-favoritos"
              draggable
              onClick={(e) => {
                e.preventDefault();
                alert("👉 Arraste este botão para a barra de favoritos do Chrome/Edge e clique nele quando estiver dentro de uma loja da Shopee!");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                borderRadius: "10px",
                background: "linear-gradient(135deg, #ff5a1f 0%, #ff7a00 100%)",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.82rem",
                textDecoration: "none",
                cursor: "grab",
              }}
            >
              🏪 Capturar Cupom desta Loja
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(shopBookmarklet);
                setCopiedBookmarklet(true);
                setTimeout(() => setCopiedBookmarklet(false), 2500);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "8px 11px",
                borderRadius: "10px",
                background: "rgba(255,255,255,0.1)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                fontWeight: 700,
                fontSize: "0.76rem",
                cursor: "pointer",
              }}
            >
              {copiedBookmarklet ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
              {copiedBookmarklet ? "Copiado!" : "Copiar Código"}
            </button>
          </div>
        </section>
      </div>

      {/* Busca de qualquer marca na API Shopee */}
      <section
        style={{
          background: "#fff",
          borderRadius: "16px",
          padding: "1.1rem 1.25rem",
          border: "1px solid rgba(15, 23, 42, 0.08)",
          marginBottom: "1.25rem",
        }}
      >
        <form onSubmit={handleSearchShopeeApi} style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: "1 1 240px", position: "relative" }}>
            <Search size={15} style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input
              type="text"
              value={apiQuery}
              onChange={(e) => setApiQuery(e.target.value)}
              placeholder="Buscar qualquer loja/marca na API da Shopee (ex: Britânia, Mobly, Topper, Natura...)"
              style={{
                width: "100%",
                padding: "9px 12px 9px 34px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                fontSize: "0.84rem",
              }}
            />
          </div>
          <button
            type="submit"
            disabled={searchingApi || !apiQuery.trim()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              background: "#0f172a",
              color: "#fff",
              fontWeight: 800,
              fontSize: "0.83rem",
              cursor: searchingApi ? "not-allowed" : "pointer",
            }}
          >
            {searchingApi ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Buscar Loja na API Shopee
          </button>
        </form>

        {apiResults.length > 0 && (
          <div style={{ marginTop: "0.9rem", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "8px" }}>
            {apiResults.map((resShop) => {
              const sid = String(resShop.shopId);
              const commPct = (Number(resShop.commissionRate || 0) * 100).toFixed(1);
              return (
                <div
                  key={sid}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "8px 10px",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    background: "#f8fafc",
                  }}
                >
                  {resShop.imageUrl ? (
                    <img
                      src={resShop.imageUrl}
                      alt={resShop.shopName}
                      style={{ width: "38px", height: "38px", borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                    />
                  ) : (
                    <Store size={22} color="#ee4d2d" />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: "0.82rem", color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {resShop.shopName}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#15803d", fontWeight: 700 }}>
                      Comissão {commPct}% · ★ {Number(resShop.ratingStar || 0).toFixed(1)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={addingShopId === sid}
                    onClick={() => void handleAddFromSearch(resShop)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "6px 10px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#16a34a",
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: "0.74rem",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <Plus size={13} /> Publicar
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Lista de lojas publicadas em /lojas-com-cupom */}
      <section
        style={{
          background: "#fff",
          borderRadius: "18px",
          padding: "1.25rem",
          border: "1px solid rgba(15, 23, 42, 0.08)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", marginBottom: "1rem" }}>
          <div style={{ fontFamily: "var(--font-outfit)", fontWeight: 800, fontSize: "1.02rem", color: "#0f172a" }}>
            🏪 Lojas Publicadas em /lojas-com-cupom ({shops.length})
          </div>
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrar loja publicada..."
            style={{
              padding: "7px 12px",
              borderRadius: "10px",
              border: "1px solid #e2e8f0",
              fontSize: "0.82rem",
              width: "220px",
            }}
          />
        </div>

        {filteredShops.length === 0 ? (
          <div style={{ textAlign: "center", padding: "2rem", color: "#64748b" }}>
            Clique em <strong>Sincronizar Lojas Oficiais</strong> acima para preencher automaticamente com as marcas Shopee Mall!
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {filteredShops.map((shop) => {
              const isEditing = editingId === shop.shopId;
              const isBusy = busyId === shop.shopId;
              const commPct = (shop.commissionRate * 100).toFixed(1);

              return (
                <div
                  key={shop.shopId}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "14px",
                    border: "1px solid #e2e8f0",
                    background: shop.active ? "#fff" : "#f8fafc",
                    opacity: shop.active ? 1 : 0.65,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: "240px", flex: 1 }}>
                      {shop.imageUrl ? (
                        <img
                          src={shop.imageUrl}
                          alt={shop.shopName}
                          style={{ width: "44px", height: "44px", borderRadius: "50%", objectFit: "cover", border: "1px solid #e2e8f0", flexShrink: 0 }}
                        />
                      ) : (
                        <Store size={24} color="#ee4d2d" />
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <strong style={{ fontSize: "0.92rem", color: "#0f172a" }}>{shop.shopName}</strong>
                          {shop.isOfficialMall && (
                            <span style={{ padding: "2px 7px", borderRadius: "999px", background: "#fee2e2", color: "#b91c1c", fontSize: "0.66rem", fontWeight: 800 }}>
                              Shopee Mall
                            </span>
                          )}
                          <span style={{ padding: "2px 7px", borderRadius: "999px", background: "#dcfce7", color: "#15803d", fontSize: "0.7rem", fontWeight: 800 }}>
                            Comissão {commPct}%
                          </span>
                          <span style={{ fontSize: "0.72rem", color: "#b45309", fontWeight: 700 }}>
                            ★ {shop.ratingStar.toFixed(1)}
                          </span>
                          {shop.couponCode && (
                            <code style={{ padding: "2px 7px", borderRadius: "6px", border: "1px dashed #fb923c", background: "#fff7ed", color: "#c2410c", fontWeight: 900, fontSize: "0.78rem" }}>
                              {shop.couponCode}
                            </code>
                          )}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "2px" }}>
                          {shop.voucherSummary} · {shop.clicksCount || 0} clique(s) ·{" "}
                          <a
                            href={`/go-loja/${encodeURIComponent(shop.shopId)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "#2563eb", fontWeight: 700, textDecoration: "none" }}
                          >
                            Testar link afiliado ↗
                          </a>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(shop.shopId);
                            setEditCode(shop.couponCode || "");
                            setEditSummary(shop.voucherSummary || "");
                          }
                        }}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          background: isEditing ? "#0f172a" : "#fff",
                          color: isEditing ? "#fff" : "#334155",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {isEditing ? "Cancelar" : "🎟️ Código / Cupom"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePatchShop(shop.shopId, { isFeatured: !shop.isFeatured })}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "6px 9px",
                          borderRadius: "8px",
                          border: shop.isFeatured ? "1px solid #f59e0b" : "1px solid #e2e8f0",
                          background: shop.isFeatured ? "#fef3c7" : "#fff",
                          color: shop.isFeatured ? "#92400e" : "#64748b",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <Star size={13} fill={shop.isFeatured ? "#f59e0b" : "none"} />
                        Topo
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePatchShop(shop.shopId, { active: !shop.active })}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "6px 9px",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          background: shop.active ? "#ecfdf5" : "#f1f5f9",
                          color: shop.active ? "#047857" : "#64748b",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <Power size={13} />
                        {shop.active ? "Ativa" : "Pausada"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteShop(shop.shopId)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "32px",
                          height: "32px",
                          borderRadius: "8px",
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#dc2626",
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div
                      style={{
                        marginTop: "10px",
                        paddingTop: "10px",
                        borderTop: "1px dashed #cbd5e1",
                        display: "flex",
                        gap: "8px",
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <input
                        type="text"
                        value={editCode}
                        onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                        placeholder="Código do cupom (opcional, ex: MOBLY10)"
                        style={{
                          width: "210px",
                          padding: "7px 10px",
                          borderRadius: "8px",
                          border: "1px dashed #fb923c",
                          fontFamily: "monospace",
                          fontWeight: 800,
                          fontSize: "0.82rem",
                        }}
                      />
                      <input
                        type="text"
                        value={editSummary}
                        onChange={(e) => setEditSummary(e.target.value)}
                        placeholder="Resumo dos cupons (ex: R$ 20 OFF acima de R$ 99 + Cupom de Seguidor)"
                        style={{
                          flex: "1 1 260px",
                          padding: "7px 10px",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.82rem",
                        }}
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveInlineEdit(shop.shopId)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "8px 14px",
                          borderRadius: "8px",
                          border: "none",
                          background: "#16a34a",
                          color: "#fff",
                          fontWeight: 800,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                        }}
                      >
                        <Save size={14} /> Salvar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
