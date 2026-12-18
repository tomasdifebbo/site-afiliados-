"use client";

import { useEffect } from "react";
import { normalizeUtmBucket, UTM_COOKIE_NAME } from "@/lib/utmShared";

export function UtmAttributionTracker() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pathname = window.location.pathname || "/";
    if (pathname.startsWith("/admin") || pathname === "/login") return;

    const params = new URLSearchParams(window.location.search);
    const rawUtm = params.get("utm_source");
    const referer = document.referrer || "";

    const bucket = normalizeUtmBucket(rawUtm, referer);

    // Só grava cookie de atribuição se houver UTM explícito ou referer externo relevante
    if (rawUtm || bucket !== "direct") {
      const maxAge = 24 * 60 * 60; // 24 horas
      document.cookie = `${UTM_COOKIE_NAME}=${encodeURIComponent(bucket)}; path=/; max-age=${maxAge}; SameSite=Lax`;
    }

    // Registra 1 visita por sessão/origem para não inflar contagem ao navegar internamente
    const sessionKey = `achadinhos_utm_sent_${bucket}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
      sessionStorage.setItem(sessionKey, "1");
    } catch {
      // ignora restrição de storage
    }

    if (bucket === "direct" && !rawUtm) {
      return;
    }

    void fetch("/api/track/utm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        utmSource: rawUtm || bucket,
        path: pathname,
      }),
    }).catch(() => {});
  }, []);

  return null;
}
