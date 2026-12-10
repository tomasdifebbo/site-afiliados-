import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import PwaInstallPrompt, { InstallShortcutButton } from "@/components/PwaInstallPrompt";
import MobileBottomNav from "@/components/MobileBottomNav";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });

export const metadata: Metadata = {
  metadataBase: new URL("https://achadinhosdodia.com.br"),
  title: "Achadinhos do Dia | Melhores Ofertas Shopee, Mercado Livre e Mais",
  description:
    "Curadoria diária dos produtos mais úteis, baratos e virais da internet. Compare preços entre Shopee e Mercado Livre e economize.",
  keywords: ["ofertas", "achadinhos", "shopee", "mercado livre", "promoção", "descontos", "produtos baratos"],
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Achadinhos",
  },
  openGraph: {
    title: "Achadinhos do Dia | Melhores Ofertas Shopee e Mercado Livre",
    description: "Curadoria diária dos produtos mais úteis, baratos e virais da internet.",
    images: [{ url: "/logo.png", width: 800, height: 800, alt: "Achadinhos do Dia" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ff5a1f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${outfit.variable}`}>
        <header className="glass" style={{ position: "sticky", top: 0, zIndex: 50 }}>
          <div
            className="container"
            style={{
              height: "72px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <a
              href="/"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "11px",
                flexShrink: 0,
                textDecoration: "none",
              }}
            >
              <img
                src="/logo.png"
                alt="Logo Achadinhos do Dia"
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: "2px solid rgba(255, 90, 31, 0.35)",
                  boxShadow: "0 4px 14px rgba(15, 23, 42, 0.12)",
                  flexShrink: 0,
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.12 }}>
                <span
                  className="header-logo-text"
                  style={{
                    fontFamily: "var(--font-outfit)",
                    fontSize: "1.42rem",
                    fontWeight: 900,
                    color: "#0f172a",
                    margin: 0,
                    letterSpacing: "-0.03em",
                  }}
                >
                  Achadinhos <span style={{ color: "#ff5a1f" }}>do Dia</span>
                </span>
                <span
                  className="header-subtitle"
                  style={{
                    fontSize: "0.64rem",
                    fontWeight: 800,
                    color: "#f59e0b",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                  }}
                >
                  Ofertas Verificadas
                </span>
              </div>
            </a>

            <nav className="header-nav" style={{ display: "flex", gap: "0.4rem", flexShrink: 0, alignItems: "center" }}>
              <a href="/" className="nav-pill nav-pill-desktop-only">
                Home
              </a>
              <a href="/ofertas-relampago" className="nav-pill nav-pill-flash">
                ⚡ Relâmpago
              </a>
              <a href="/categorias" className="nav-pill nav-pill-desktop-only">
                Categorias
              </a>
              <a href="/blog" className="nav-pill nav-pill-desktop-only">
                Blog
              </a>
            </nav>
          </div>
        </header>

        <main>{children}</main>

        <footer className="site-footer">
          <div className="container">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: "2.5rem",
                marginBottom: "3rem",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "1rem" }}>
                  <img
                    src="/logo.png"
                    alt="Logo Achadinhos do Dia"
                    style={{
                      width: "46px",
                      height: "46px",
                      borderRadius: "50%",
                      objectFit: "cover",
                      border: "2px solid rgba(255, 90, 31, 0.55)",
                      boxShadow: "0 4px 16px rgba(255, 90, 31, 0.25)",
                      flexShrink: 0,
                    }}
                  />
                  <div>
                    <h3
                      style={{
                        fontFamily: "var(--font-outfit)",
                        margin: 0,
                        fontSize: "1.25rem",
                        fontWeight: 800,
                        color: "#ffffff",
                        letterSpacing: "-0.02em",
                      }}
                    >
                      Achadinhos do Dia
                    </h3>
                    <span style={{ fontSize: "0.74rem", color: "#fbbf24", fontWeight: 700 }}>
                      Curadoria diária de ofertas
                    </span>
                  </div>
                </div>
                <p style={{ color: "#94a3b8", fontSize: "0.9rem", lineHeight: 1.6 }}>
                  Sua curadoria diária de produtos úteis e virais com comparação entre Shopee e Mercado Livre.
                </p>
                <InstallShortcutButton />
              </div>
              <div>
                <h4 style={{ marginBottom: "1rem", color: "#ffffff", fontSize: "0.95rem", fontWeight: 800 }}>
                  Links Úteis
                </h4>
                <ul style={{ listStyle: "none", display: "grid", gap: "0.6rem", fontSize: "0.9rem" }}>
                  <li>
                    <a href="/sobre">Sobre Nós</a>
                  </li>
                  <li>
                    <a href="/privacidade">Política de Privacidade</a>
                  </li>
                  <li>
                    <a href="/termos">Termos de Uso</a>
                  </li>
                </ul>
              </div>
              <div>
                <h4 style={{ marginBottom: "1rem", color: "#ffffff", fontSize: "0.95rem", fontWeight: 800 }}>
                  Redes Sociais
                </h4>
                <ul style={{ listStyle: "none", display: "grid", gap: "0.6rem", fontSize: "0.9rem" }}>
                  <li>
                    {process.env.NEXT_PUBLIC_INSTAGRAM_URL ? (
                      <a href={process.env.NEXT_PUBLIC_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
                        Instagram
                      </a>
                    ) : (
                      <span style={{ color: "#64748b" }}>Instagram (em breve)</span>
                    )}
                  </li>
                  <li>
                    {process.env.NEXT_PUBLIC_TIKTOK_URL ? (
                      <a href={process.env.NEXT_PUBLIC_TIKTOK_URL} target="_blank" rel="noopener noreferrer">
                        TikTok
                      </a>
                    ) : (
                      <span style={{ color: "#64748b" }}>TikTok (em breve)</span>
                    )}
                  </li>
                </ul>
              </div>
            </div>
            <div
              style={{
                borderTop: "1px solid rgba(148, 163, 184, 0.16)",
                paddingTop: "2rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.85rem",
                textAlign: "center",
                fontSize: "0.78rem",
                color: "#94a3b8",
              }}
            >
              <p style={{ maxWidth: "850px", margin: "0 auto", lineHeight: 1.65 }}>
                <strong style={{ color: "#e2e8f0" }}>Aviso de Isenção e Afiliados:</strong> O Achadinhos do Dia é um
                portal independente de curadoria de ofertas. Participamos dos Programas de Afiliados da Shopee, Mercado
                Livre e plataformas parceiras, podendo receber uma comissão sem custo adicional para você. Preços,
                frete e disponibilidade são de responsabilidade dos respectivos lojistas e plataformas.
              </p>
              <div style={{ color: "#64748b", fontWeight: 600 }}>
                © {new Date().getFullYear()} Achadinhos do Dia. Todos os direitos reservados.
              </div>
            </div>
          </div>
        </footer>
        <MobileBottomNav />
        <PwaInstallPrompt />
      </body>
    </html>
  );
}
