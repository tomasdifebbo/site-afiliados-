export type ProductConditionType = "unlocked" | "used" | "sealed" | "standard";

export interface ProductConditionInfo {
  type: ProductConditionType;
  label: string | null;
  warning: string | null;
}

const UNLOCKED_RE =
  /\b(desbloquead[oa]s?|destravad[oa]s?|tinfoil|atmosphere|hekate|cfw|jailbreak|hen|chipad[oa]s?|modificad[oa]s?|rgh|lt\s*3\.0)\b/i;

const USED_RE =
  /\b(usad[oa]s?|seminov[oa]s?|semi[-\s]?nov[oa]s?|vitrine|recondicionad[oa]s?|refurbished|open\s*box)\b/i;

const SEALED_RE =
  /\b(lacrad[oa]s?|nota\s+fiscal|nf-e|anatel|garantia\s+oficial)\b/i;

/**
 * Detecta a condição do produto pelo título para sinalizar claramente
 * itens desbloqueados/modificados, usados/seminovos ou novos lacrados.
 */
export function detectProductCondition(name: string): ProductConditionInfo {
  const text = (name || "").trim();
  if (!text) {
    return { type: "standard", label: null, warning: null };
  }

  if (UNLOCKED_RE.test(text)) {
    return {
      type: "unlocked",
      label: "Desbloqueado / Modificado",
      warning:
        "Este anúncio indica aparelho desbloqueado/modificado. Confira a descrição, garantia e regras da loja antes de comprar.",
    };
  }

  if (USED_RE.test(text)) {
    return {
      type: "used",
      label: "Usado / Seminovo",
      warning: "Produto usado, de vitrine ou recondicionado. Verifique o estado de conservação no anúncio.",
    };
  }

  if (SEALED_RE.test(text)) {
    return {
      type: "sealed",
      label: "Novo Lacrado",
      warning: null,
    };
  }

  return { type: "standard", label: null, warning: null };
}
