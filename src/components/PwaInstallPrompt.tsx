"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Download, Share, PlusSquare, Smartphone, X, Sparkles } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const DISMISS_STORAGE_KEY = "achadinhos_pwa_dismissed_at";
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

let cachedPrompt: BeforeInstallPromptEvent | null = null;
let cachedInstalled = false;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

function initPwaListeners() {
  if (typeof window === "undefined" || listenersInitialized) return;
  listenersInitialized = true;

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  if (isStandalone) {
    cachedInstalled = true;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    cachedPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener("appinstalled", () => {
    cachedPrompt = null;
    cachedInstalled = true;
    notifySubscribers();
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Ignora falhas em ambientes sem suporte/HTTPS
    });
  }
}

function subscribePwa(callback: () => void) {
  initPwaListeners();
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function getPromptSnapshot() {
  return cachedPrompt;
}

function getInstalledSnapshot() {
  return cachedInstalled;
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && !isOtherIosBrowser;
}

async function runNativeInstallPrompt(): Promise<boolean> {
  if (!cachedPrompt) return false;
  await cachedPrompt.prompt();
  const { outcome } = await cachedPrompt.userChoice;
  if (outcome === "accepted") {
    cachedPrompt = null;
    cachedInstalled = true;
    notifySubscribers();
  }
  return true;
}

function IosInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="pwa-ios-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Como adicionar atalho no iPhone"
      onClick={onClose}
    >
      <div className="pwa-ios-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pwa-ios-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <img
              src="/icons/icon-192.png"
              alt="Achadinhos do Dia"
              width={40}
              height={40}
              style={{ borderRadius: "10px", objectFit: "cover" }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: "1rem", color: "#0f172a" }}>
                Adicionar na Tela de Início
              </div>
              <div style={{ fontSize: "0.78rem", color: "#64748b" }}>
                Atalho rápido no seu iPhone / iPad
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar instruções"
            className="pwa-close-btn"
          >
            <X size={18} />
          </button>
        </div>

        <ol className="pwa-ios-steps">
          <li>
            <span className="pwa-step-icon">
              <Share size={18} />
            </span>
            <span>
              Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari.
            </span>
          </li>
          <li>
            <span className="pwa-step-icon">
              <PlusSquare size={18} />
            </span>
            <span>
              Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.
            </span>
          </li>
        </ol>

        <button type="button" onClick={onClose} className="pwa-modal-done-btn">
          Entendi
        </button>
      </div>
    </div>
  );
}

export function InstallShortcutButton() {
  useSyncExternalStore(subscribePwa, getPromptSnapshot, () => null);
  const isInstalled = useSyncExternalStore(subscribePwa, getInstalledSnapshot, () => false);
  const [mounted, setMounted] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosModal, setShowIosModal] = useState(false);
  const [showManualTip, setShowManualTip] = useState(false);

  useEffect(() => {
    initPwaListeners();
    setMounted(true);
    setIsIos(detectIosSafari());
  }, []);

  if (!mounted || isInstalled) return null;

  const handleInstallClick = async () => {
    if (await runNativeInstallPrompt()) return;
    if (isIos) {
      setShowIosModal(true);
      return;
    }
    setShowManualTip((prev) => !prev);
  };

  return (
    <div style={{ marginTop: "1rem" }}>
      <button
        type="button"
        onClick={handleInstallClick}
        className="pwa-footer-install-btn"
      >
        <Smartphone size={16} />
        <span>Baixar atalho no celular</span>
      </button>

      {showManualTip && (
        <p className="pwa-manual-tip">
          Abra o menu do navegador (<strong>⋮</strong>) e toque em{" "}
          <strong>&quot;Adicionar à tela inicial&quot;</strong> ou{" "}
          <strong>&quot;Instalar aplicativo&quot;</strong>.
        </p>
      )}

      {showIosModal && <IosInstallModal onClose={() => setShowIosModal(false)} />}
    </div>
  );
}

export default function PwaInstallPrompt() {
  const pathname = usePathname();
  const deferredPrompt = useSyncExternalStore(subscribePwa, getPromptSnapshot, () => null);
  const isInstalled = useSyncExternalStore(subscribePwa, getInstalledSnapshot, () => false);
  const [mounted, setMounted] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [showIosModal, setShowIosModal] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);

  useEffect(() => {
    initPwaListeners();
    setMounted(true);
    setIsIos(detectIosSafari());

    try {
      const saved = localStorage.getItem(DISMISS_STORAGE_KEY);
      if (saved) {
        const elapsed = Date.now() - Number(saved);
        setDismissed(elapsed < DISMISS_DURATION_MS);
      } else {
        setDismissed(false);
      }
    } catch {
      setDismissed(false);
    }
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setShowManualGuide(false);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {}
  };

  const handleInstall = async () => {
    if (await runNativeInstallPrompt()) return;
    if (isIos) {
      setShowIosModal(true);
      return;
    }
    setShowManualGuide((prev) => !prev);
  };

  const isAdminOrLogin = pathname?.startsWith("/admin") || pathname === "/login";
  const canShowBalloon = mounted && !isInstalled && !dismissed && !isAdminOrLogin;

  if (!canShowBalloon && !showIosModal) return null;

  const ctaLabel = deferredPrompt
    ? "Instalar atalho agora"
    : isIos
      ? "Ver como adicionar"
      : showManualGuide
        ? "Ocultar passo a passo"
        : "Como salvar no celular";

  return (
    <>
      {canShowBalloon && (
        <div
          className="pwa-welcome-balloon"
          role="dialog"
          aria-live="polite"
          aria-label="Aviso de atalho no celular"
        >
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar balão informativo"
            className="pwa-balloon-close"
          >
            <X size={16} />
          </button>

          <div className="pwa-balloon-badge">
            <Sparkles size={12} />
            <span>Atalho no seu celular</span>
          </div>

          <div className="pwa-balloon-body">
            <img
              src="/icons/icon-192.png"
              alt="Ícone Achadinhos do Dia"
              width={48}
              height={48}
              className="pwa-balloon-icon"
            />
            <div className="pwa-balloon-copy">
              <div className="pwa-balloon-title">
                Salve o Achadinhos do Dia na tela inicial!
              </div>
              <p className="pwa-balloon-desc">
                Baixe o ícone de atalho para abrir as ofertas do dia em 1 toque, direto do seu celular.
              </p>
            </div>
          </div>

          {showManualGuide && (
            <div className="pwa-balloon-guide">
              <div>
                <strong>Android (Chrome):</strong> toque em <strong>⋮</strong> →{" "}
                <em>&quot;Adicionar à tela inicial&quot;</em>.
              </div>
              <div>
                <strong>iPhone (Safari):</strong> toque em <strong>Compartilhar</strong> →{" "}
                <em>&quot;Adicionar à Tela de Início&quot;</em>.
              </div>
            </div>
          )}

          <div className="pwa-balloon-actions">
            <button type="button" onClick={handleInstall} className="pwa-balloon-cta">
              <Download size={15} />
              <span>{ctaLabel}</span>
            </button>
            <button type="button" onClick={handleDismiss} className="pwa-balloon-later">
              Agora não
            </button>
          </div>
        </div>
      )}

      {showIosModal && <IosInstallModal onClose={() => setShowIosModal(false)} />}
    </>
  );
}
