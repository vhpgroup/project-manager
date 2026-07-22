import { requireAuth } from "@/modules/auth/session";
import { logoutAction } from "@/modules/auth/actions";
import { getCurrentOrganization } from "@/modules/organizations/service";
import type { PermissionCode } from "@/modules/permissions/catalog";
import { hasPermission } from "@/modules/permissions/service";
import { Icon } from "@/components/icons";
import { NavLinks, type NavEntry } from "./nav-links";
import { MobileNav } from "./mobile-nav";

export const dynamic = "force-dynamic";

interface NavItem extends NavEntry {
  permission?: PermissionCode;
}

// Business modules appear here as their phases ship.
const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", icon: "dashboard" },
  { href: "/alerts", label: "Cảnh báo", icon: "bell", permission: "tender.read" },
  { href: "/tenders", label: "Gói thầu", icon: "briefcase", permission: "tender.read" },
  { href: "/purchasing", label: "Mua hàng", icon: "cart", permission: "purchasing.read" },
  {
    href: "/purchasing/returns",
    label: "Trả hàng NCC",
    icon: "undo",
    permission: "inventory.read",
  },
  {
    href: "/purchasing/invoices",
    label: "Hóa đơn NCC",
    icon: "invoice",
    permission: "invoice.read",
  },
  { href: "/finance", label: "Công nợ", icon: "wallet", permission: "finance.read" },
  { href: "/customers", label: "Khách hàng", icon: "users", permission: "customer.read" },
  {
    href: "/suppliers",
    label: "Nhà cung cấp",
    icon: "building",
    permission: "supplier.read",
  },
  {
    href: "/admin/users",
    label: "Người dùng",
    icon: "user-plus",
    permission: "user.manage",
  },
  { href: "/audit", label: "Nhật ký hệ thống", icon: "clock", permission: "audit.read" },
];

function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button
        type="submit"
        className="flex h-8 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
      >
        <Icon name="logout" className="h-3.5 w-3.5" />
        Đăng xuất
      </button>
    </form>
  );
}

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAuth();
  const org = await getCurrentOrganization(ctx);

  const visibleNav: NavEntry[] = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(ctx, item.permission),
  ).map(({ href, label, icon }) => ({ href, label, icon }));

  const initial = ctx.fullName.trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen">
      {/* M365-style suite header */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-12 items-center gap-2 bg-brand px-2 text-white sm:px-3">
        <MobileNav
          items={visibleNav}
          orgName={org.name}
          userName={ctx.fullName}
          logoutSlot={<LogoutButton />}
        />
        <div className="flex min-w-0 items-center gap-2.5 pl-1">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/20 text-sm font-bold">
            T
          </span>
          <span className="truncate text-[15px] font-semibold">
            Quản lý gói thầu
          </span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden max-w-56 truncate text-xs text-white/85 sm:block">
            {org.name}
          </span>
          <span
            title={`${ctx.fullName} — ${ctx.email}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/25 text-xs font-bold"
          >
            {initial}
          </span>
        </div>
      </header>

      {/* Desktop sidebar (light, Fluent) */}
      <aside className="fixed bottom-0 left-0 top-12 z-30 hidden w-60 flex-col border-r border-slate-200 bg-slate-50 lg:flex">
        <div className="flex-1 overflow-y-auto py-3">
          <NavLinks items={visibleNav} />
        </div>
        <div className="border-t border-slate-200 px-3 py-3">
          <div className="flex items-center gap-2.5 px-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-slate-900">
                {ctx.fullName}
              </p>
              <p className="truncate text-[11px] text-slate-500">{ctx.email}</p>
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1 px-1">
            {ctx.roleCodes.map((role) => (
              <span
                key={role}
                className="rounded-sm bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
              >
                {role}
              </span>
            ))}
          </div>
          <div className="mt-3">
            <LogoutButton />
          </div>
        </div>
      </aside>

      {/* Content column */}
      <div className="flex min-h-screen flex-col pt-12 lg:pl-60">
        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
