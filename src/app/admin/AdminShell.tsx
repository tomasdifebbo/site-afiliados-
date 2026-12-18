"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  FolderOpen,
  FileText,
  ChevronLeft,
  TrendingUp,
  Store,
  Video,
  Menu,
  X,
} from "lucide-react";
import { LogoutButton } from "./LogoutButton";

const ADMIN_LINKS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/produtos", label: "Produtos", icon: ShoppingBag },
  { href: "/admin/importar", label: "Importar Shopee", icon: TrendingUp },
  { href: "/admin/cupons", label: "Lojas com Cupom", icon: Store },
  { href: "/admin/categorias", label: "Categorias", icon: FolderOpen },
  { href: "/admin/blog", label: "Blog", icon: FileText },
  { href: "/admin/youtube", label: "Canal YouTube", icon: Video },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const activeLink =
    ADMIN_LINKS.find((item) =>
      item.href === "/admin"
        ? pathname === "/admin"
        : pathname === item.href || pathname?.startsWith(`${item.href}/`)
    ) ?? ADMIN_LINKS[0];

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
      {ADMIN_LINKS.map(({ href, label, icon: Icon }) => {
        const isActive =
          href === "/admin"
            ? pathname === "/admin"
            : pathname === href || pathname?.startsWith(`${href}/`);

        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={`admin-nav-link${isActive ? " is-active" : ""}`}
            aria-current={isActive ? "page" : undefined}
          >
            <Icon size={20} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const renderSidebarFooter = () => (
    <div style={{ marginTop: "auto", padding: "1rem 0.5rem 0", borderTop: "1px solid rgba(0,0,0,0.05)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          fontSize: "0.75rem",
          fontWeight: 700,
          color: "#16a34a",
          background: "#dcfce7",
          padding: "6px 10px",
          borderRadius: "8px",
          marginBottom: "10px",
        }}
      >
        <span
          style={{
            width: "8px",
            height: "8px",
            borderRadius: "50%",
            backgroundColor: "#16a34a",
            display: "inline-block",
          }}
        />
        <span>Painel Ativo</span>
      </div>
      <Link
        href="/"
        style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.9rem", color: "#666", fontWeight: 600 }}
      >
        <ChevronLeft size={16} /> Voltar ao Site
      </Link>
      <LogoutButton />
    </div>
  );

  return (
    <div className="admin-shell">
      {/* Barra superior mobile (< 768px) */}
      <div className="admin-mobile-bar">
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
          <img
            src="/icons/icon-192.png"
            alt="Logo Achadinhos do Dia"
            width={34}
            height={34}
            style={{ borderRadius: "50%", objectFit: "cover", border: "2px solid #0066FF", flexShrink: 0 }}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: "var(--font-outfit)", fontWeight: 800, fontSize: "0.95rem", color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Painel Admin · <span style={{ color: "hsl(var(--primary))" }}>{activeLink.label}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-label={drawerOpen ? "Fechar menu admin" : "Abrir menu admin"}
          aria-expanded={drawerOpen}
          className="admin-menu-btn"
        >
          {drawerOpen ? <X size={20} /> : <Menu size={20} />}
          <span>Menu</span>
        </button>
      </div>

      {/* Gaveta deslizante mobile */}
      {drawerOpen && (
        <div className="admin-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside className="admin-drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu administrativo">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.25rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <img
                  src="/icons/icon-192.png"
                  alt="Logo Achadinhos do Dia"
                  width={38}
                  height={38}
                  style={{ borderRadius: "50%", objectFit: "cover", border: "2px solid #0066FF" }}
                />
                <div>
                  <div style={{ fontFamily: "var(--font-outfit)", fontWeight: 800, fontSize: "1rem", color: "#0f172a" }}>
                    Achadinhos <span style={{ color: "hsl(var(--primary))" }}>do Dia</span>
                  </div>
                  <div style={{ fontSize: "0.65rem", fontWeight: 800, color: "#f59e0b", textTransform: "uppercase" }}>
                    Painel Oficial
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Fechar menu"
                className="pwa-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            {renderNavLinks(() => setDrawerOpen(false))}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Sidebar fixa no desktop (>= 768px) */}
      <aside className="admin-sidebar" aria-label="Menu lateral administrativo">
        <div style={{ marginBottom: "2rem", padding: "0 0.5rem", display: "flex", alignItems: "center", gap: "10px" }}>
          <img
            src="/icons/icon-192.png"
            alt="Logo Achadinhos do Dia"
            width={42}
            height={42}
            style={{
              borderRadius: "50%",
              objectFit: "cover",
              border: "2px solid #0066FF",
              boxShadow: "0 0 10px rgba(0, 102, 255, 0.35)",
              flexShrink: 0,
            }}
          />
          <div>
            <div style={{ fontFamily: "var(--font-outfit)", fontWeight: 800, fontSize: "1.05rem", color: "#0f172a" }}>
              Achadinhos <span style={{ color: "hsl(var(--primary))" }}>do Dia</span>
            </div>
            <div style={{ fontSize: "0.65rem", fontWeight: 800, color: "#f59e0b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Painel Oficial
            </div>
          </div>
        </div>

        {renderNavLinks()}
        {renderSidebarFooter()}
      </aside>

      {/* Conteúdo principal */}
      <main className="admin-main">{children}</main>
    </div>
  );
}
