import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getTenderById } from "@/modules/tenders/service";
import { StatusBadge } from "@/components/ui";
import { TenderTabNav } from "./tab-nav";

export const dynamic = "force-dynamic";

export default async function TenderDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId } = await params;
  const tender = await getTenderById(ctx, tenderId);
  const canWrite = hasPermission(ctx, "tender.write");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">{tender.code}</h1>
            <StatusBadge status={tender.status} />
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{tender.name}</p>
          <p className="mt-0.5 text-xs text-slate-400">
            Khách hàng: {tender.customer.name}
            {tender.manager ? ` — Phụ trách: ${tender.manager.fullName}` : ""}
          </p>
        </div>
        {canWrite ? (
          <Link
            href={`/tenders/${tender.id}/edit`}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Sửa thông tin
          </Link>
        ) : null}
      </div>

      <TenderTabNav tenderId={tender.id} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
