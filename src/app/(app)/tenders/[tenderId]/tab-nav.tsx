"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Fluent pivot/underline tabs — selected tab gets a brand underline. */
export function TenderTabNav({ tenderId }: { tenderId: string }) {
  const pathname = usePathname();
  const base = `/tenders/${tenderId}`;

  const tabs = [
    { href: base, label: "Tổng quan", exact: true },
    { href: `${base}/items`, label: "Hàng hóa & đối soát" },
    { href: `${base}/purchasing`, label: "Mua hàng" },
    { href: `${base}/deliveries`, label: "Giao hàng" },
    { href: `${base}/acceptances`, label: "Nghiệm thu" },
    { href: `${base}/invoicing`, label: "Hóa đơn & thanh toán" },
    { href: `${base}/costs`, label: "Chi phí" },
    { href: `${base}/contracts`, label: "Hợp đồng" },
    { href: `${base}/documents`, label: "Chứng từ" },
    { href: `${base}/import`, label: "Nhập Excel" },
  ];

  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <nav className="flex w-max min-w-full gap-1 border-b border-slate-200">
        {tabs.map((tab) => {
          const active = tab.exact
            ? pathname === tab.href
            : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative whitespace-nowrap rounded-t-md px-3 pb-2.5 pt-2 text-[13px] transition hover:bg-slate-100 ${
                active
                  ? "font-semibold text-slate-900"
                  : "font-normal text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
              <span
                className={`absolute inset-x-2 bottom-0 h-[3px] rounded-t-full ${
                  active ? "bg-brand" : "bg-transparent"
                }`}
              />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
