"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export interface NavEntry {
  href: string;
  label: string;
  icon: IconName;
}

/**
 * Fluent nav items (light rail): selected item gets a tinted background and
 * the signature brand accent bar on the left — like Teams / M365 admin.
 */
export function NavLinks({
  items,
  onNavigate,
}: {
  items: NavEntry[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav className="space-y-0.5 px-2">
      {items.map((item) => {
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`group relative flex h-9 items-center gap-3 rounded-md px-3 text-sm transition ${
              active
                ? "bg-slate-200/70 font-semibold text-slate-900"
                : "font-normal text-slate-700 hover:bg-slate-200/40 hover:text-slate-900"
            }`}
          >
            <span
              className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition ${
                active ? "bg-brand" : "bg-transparent"
              }`}
            />
            <Icon
              name={item.icon}
              className={`h-[18px] w-[18px] shrink-0 ${
                active ? "text-brand" : "text-slate-600 group-hover:text-slate-800"
              }`}
            />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
