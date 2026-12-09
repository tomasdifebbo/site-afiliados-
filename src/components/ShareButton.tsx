"use client";

import { useState, type CSSProperties } from "react";
import { Share2, Check } from "lucide-react";

interface ShareButtonProps {
  title: string;
  label?: string;
  style?: CSSProperties;
}

export default function ShareButton({
  title,
  label = "Compartilhar este artigo",
  style,
}: ShareButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback silencioso caso o navegador bloqueie clipboard
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      className="btn btn-secondary"
      style={{ gap: "8px", ...style }}
      aria-live="polite"
    >
      {copied ? <Check size={18} /> : <Share2 size={18} />}
      {copied ? "Link copiado!" : label}
    </button>
  );
}
