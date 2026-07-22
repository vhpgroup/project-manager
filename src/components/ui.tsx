import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** Server-safe UI primitives — Microsoft Fluent 2 styling. */

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {subtitle ? (
          <div className="mt-1 text-sm text-slate-600">{subtitle}</div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

/** Fluent buttons: 32px height, 4px radius, semibold. */
export function LinkButton({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  const className =
    variant === "primary"
      ? "inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-sm font-semibold text-white transition hover:bg-brand-hover active:bg-brand-pressed"
      : "inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 active:bg-slate-200";
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** Anchor styled like a Fluent secondary button — for file downloads. */
export function DownloadLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
    >
      <Icon name="download" className="h-4 w-4" />
      {children}
    </a>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

/** KPI card for dashboards. */
export function Kpi({
  label,
  value,
  icon,
  tone = "default",
}: {
  label: string;
  value: string;
  icon?: IconName;
  tone?: "default" | "green" | "red" | "amber" | "blue";
}) {
  const tones: Record<string, { text: string; chip: string }> = {
    default: { text: "text-slate-900", chip: "bg-slate-100 text-slate-600" },
    green: { text: "text-emerald-700", chip: "bg-emerald-50 text-emerald-700" },
    red: { text: "text-red-700", chip: "bg-red-50 text-red-600" },
    amber: { text: "text-amber-700", chip: "bg-amber-50 text-amber-700" },
    blue: { text: "text-brand", chip: "bg-brand-tint text-brand" },
  };
  const style = tones[tone] ?? tones.default!;
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-600">{label}</p>
        {icon ? (
          <span className={`rounded-md p-1.5 ${style.chip}`}>
            <Icon name={icon} className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      <p className={`mt-2 truncate text-xl font-semibold sm:text-2xl ${style.text}`}>
        {value}
      </p>
    </Card>
  );
}

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      <span className="rounded-full bg-slate-100 p-3 text-slate-400">
        <Icon name="file" className="h-6 w-6" />
      </span>
      <p className="text-sm text-slate-600">{message}</p>
      {action}
    </div>
  );
}

const DOCUMENT_STATUS_STYLES: Record<
  string,
  { label: string; className: string; dot: string }
> = {
  DRAFT: {
    label: "Nháp",
    className: "border-amber-200 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
  },
  CONFIRMED: {
    label: "Đã xác nhận",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-600",
  },
  CANCELLED: {
    label: "Đã hủy",
    className: "border-slate-300 bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
  },
  ACTIVE: {
    label: "Đang thực hiện",
    className: "border-brand-stroke bg-brand-tint text-brand",
    dot: "bg-brand",
  },
  COMPLETED: {
    label: "Hoàn thành",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-600",
  },
};

/** Fluent badge: 4px radius, tinted fill with matching stroke. */
export function StatusBadge({ status }: { status: string }) {
  const style = DOCUMENT_STATUS_STYLES[status] ?? {
    label: status,
    className: "border-slate-300 bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${style.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

/** Fluent DataGrid header: sentence case, semibold, no uppercase. */
export function Th({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold text-slate-600 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <td className={`px-3 py-2.5 text-sm text-slate-900 ${className}`}>
      {children}
    </td>
  );
}

/** Simple pagination links preserving existing query params. */
export function Pagination({
  page,
  totalPages,
  basePath,
  searchParams,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  searchParams?: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;
  const buildHref = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      if (value) params.set(key, value);
    }
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };
  return (
    <div className="mt-4 flex items-center gap-2 text-sm">
      {page > 1 ? (
        <Link
          href={buildHref(page - 1)}
          className="inline-flex h-7 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
        >
          ← Trước
        </Link>
      ) : null}
      <span className="text-xs text-slate-600">
        Trang {page}/{totalPages}
      </span>
      {page < totalPages ? (
        <Link
          href={buildHref(page + 1)}
          className="inline-flex h-7 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
        >
          Sau →
        </Link>
      ) : null}
    </div>
  );
}
