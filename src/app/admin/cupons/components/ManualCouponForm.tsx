"use client";

import { useState } from "react";
import { Plus, Loader2, X } from "lucide-react";
import type { CouponStore } from "@/lib/coupons";
import { safeResponseJson } from "@/lib/safeJson";

interface ManualCouponFormProps {
  onCreated: () => Promise<void> | void;
  onClose: () => void;
}

export function ManualCouponForm({ onCreated, onClose }: ManualCouponFormProps) {
  const [store, setStore] = useState<CouponStore>("shopee");
  const [code, setCode] = useState("");
  const [discountLabel, setDiscountLabel] = useState("");
  const [title, setTitle] = useState("");
  const [minSpend, setMinSpend] = useState("");
  const [category, setCategory] = useState("Geral");
  const [rules, setRules] = useState("");
  const [affiliateUrl, setAffiliateUrl] = useState("");
  const [expiresDate, setExpiresDate] = useState("");
  const [isFeatured, setIsFeatured] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !code.trim()) {
      setError("Informe pelo menos o código ou o título do cupom.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const expiresAt = expiresDate ? `${expiresDate}T23:59:59-03:00` : null;
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store,
          code: code.trim() || null,
          discountLabel: discountLabel.trim() || (code.trim() ? "Cupom Ativo" : "Oferta Oficial"),
          title: title.trim() || `Cupom ${code.trim().toUpperCase()}`,
          minSpend: minSpend.trim() || null,
          category: category.trim() || "Geral",
          rules: rules.trim() || null,
          affiliateUrl: affiliateUrl.trim() || undefined,
          expiresAt,
          source: "manual",
          isFeatured,
          active: true,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data?.success) {
        setError(data?.error || "Erro ao cadastrar cupom.");
        return;
      }
      await onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Erro ao salvar cupom.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        background: "#ffffff",
        borderRadius: "16px",
        padding: "1.25rem",
        border: "1.5px solid #ff5a1f",
        boxShadow: "0 10px 28px -10px rgba(255, 90, 31, 0.25)",
        marginBottom: "1.25rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.9rem" }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-outfit)", fontSize: "1.02rem", fontWeight: 800, color: "#0f172a" }}>
          ➕ Novo Cupom Manual
        </h3>
        <button
          type="button"
          onClick={onClose}
          style={{ background: "#f1f5f9", border: "none", borderRadius: "50%", width: "28px", height: "28px", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
        >
          <X size={15} />
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "10px", marginBottom: "10px" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Loja
          <select
            value={store}
            onChange={(e) => setStore(e.target.value as CouponStore)}
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          >
            <option value="shopee">🟠 Shopee</option>
            <option value="mercadolivre">🟡 Mercado Livre</option>
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Código do Cupom (opcional)
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Ex: F1MD012"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontFamily: "monospace", fontWeight: 800, fontSize: "0.86rem" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Selo de Desconto
          <input
            type="text"
            value={discountLabel}
            onChange={(e) => setDiscountLabel(e.target.value)}
            placeholder="Ex: R$ 20 OFF ou 15% OFF"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Válido até (opcional)
          <input
            type="date"
            value={expiresDate}
            onChange={(e) => setExpiresDate(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", marginBottom: "10px" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Título do Cupom
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: R$ 20 OFF em compras acima de R$ 99 na Shopee"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Compra Mínima (opcional)
          <input
            type="text"
            value={minSpend}
            onChange={(e) => setMinSpend(e.target.value)}
            placeholder="Ex: Acima de R$ 99"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Categoria
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Geral, Beleza, Casa..."
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "10px", marginBottom: "10px" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Link da Loja/Campanha (deixe vazio p/ usar Central de Cupons com seu afiliado)
          <input
            type="url"
            value={affiliateUrl}
            onChange={(e) => setAffiliateUrl(e.target.value)}
            placeholder="https://shopee.com.br/... (converte automático pro seu afiliado)"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
          Regras / Observação (opcional)
          <input
            type="text"
            value={rules}
            onChange={(e) => setRules(e.target.value)}
            placeholder="Ex: Válido no app para produtos selecionados"
            style={{ padding: "8px 10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
          />
        </label>
      </div>

      {error && (
        <div style={{ color: "#b91c1c", fontSize: "0.8rem", fontWeight: 700, marginBottom: "8px" }}>
          ⚠️ {error}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", fontWeight: 700, color: "#334155", cursor: "pointer" }}>
          <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
          ⭐ Destacar na faixa de cupons da Home
        </label>

        <button
          type="submit"
          disabled={saving}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 18px",
            borderRadius: "10px",
            border: "none",
            background: "#0f172a",
            color: "#fff",
            fontWeight: 800,
            fontSize: "0.84rem",
            cursor: saving ? "not-allowed" : "pointer",
          }}
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
          {saving ? "Salvando..." : "Salvar Cupom"}
        </button>
      </div>
    </form>
  );
}
