"use client";
import { usePathname } from "next/navigation";
import { ChartColumn, Store, Package, UsersRound, Layers } from "lucide-react";

const links = [
  { href: "/dashboard", label: "Dashboard", icon: ChartColumn },
  { href: "/kelola", label: "Kelola usaha", icon: Store },
  { href: "/karyawan", label: "Karyawan", icon: UsersRound },
  { href: "/stok", label: "Stok cabang", icon: Package },
];
export function MerchantMenu({ business }: { business: string }) {
  const path = usePathname();
  return (
    <aside className="merchant-menu">
      <a className="menu-brand" href="/dashboard">
        <Layers size={24} /> Buku Cabang
      </a>
      <span className="menu-business">{business}</span>
      <nav aria-label="Menu merchant">
        {links.map(({ href, label, icon: Icon }) => {
          const active =
            path === href ||
            path.startsWith(href + "/") ||
            (href === "/stok" && path.startsWith("/nota/"));
          return (
            <a
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={19} />
              {label}
            </a>
          );
        })}
        <a href="/usaha">Pilih usaha</a>
      </nav>
    </aside>
  );
}
