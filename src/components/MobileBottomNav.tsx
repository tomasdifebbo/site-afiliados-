"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Search, Store, BookOpen } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Início", icon: Home },
  { href: "/lojas-com-cupom", label: "Lojas", icon: Store },
  { href: "/categorias", label: "Categorias", icon: LayoutGrid },
  { href: "/busca", label: "Buscar", icon: Search },
  { href: "/blog", label: "Blog", icon: BookOpen },
];

export default function MobileBottomNav() {
  const pathname = usePathname();

  if (pathname?.startsWith("/admin") || pathname === "/login") {
    return null;
  }

  return (
    <nav className="mobile-bottom-nav" aria-label="Navegação principal mobile">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const isActive =
          href === "/"
            ? pathname === "/"
            : pathname === href ||
              pathname?.startsWith(`${href}/`) ||
              (href === "/lojas-com-cupom" && pathname?.startsWith("/loja/")) ||
              (href === "/categorias" && pathname?.startsWith("/categoria/"));

        return (
          <Link
            key={href}
            href={href}
            className={`mobile-bottom-nav-item${isActive ? " is-active" : ""}`}
            aria-current={isActive ? "page" : undefined}
          >
            <Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
