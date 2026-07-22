import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import {
  ALERT_TYPE_LABELS,
  computeAlerts,
  type Alert,
} from "@/modules/reporting/alerts";
import { Card, EmptyState, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Cảnh báo" };
export const dynamic = "force-dynamic";

const SEVERITY_STYLES: Record<Alert["severity"], string> = {
  danger: "border-l-red-500 bg-red-50/50",
  warning: "border-l-amber-500 bg-amber-50/50",
  info: "border-l-blue-400 bg-blue-50/40",
};

export default async function AlertsPage() {
  const ctx = await requirePermission("tender.read");
  const alerts = await computeAlerts(ctx);

  const counts = new Map<string, number>();
  for (const alert of alerts) {
    counts.set(alert.type, (counts.get(alert.type) ?? 0) + 1);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Cảnh báo"
        subtitle={`${alerts.length} cảnh báo — tính trực tiếp từ chứng từ đã xác nhận, theo quyền của bạn`}
      />

      {counts.size > 0 ? (
        <div className="flex flex-wrap gap-2">
          {[...counts.entries()].map(([type, count]) => (
            <span
              key={type}
              className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
            >
              {ALERT_TYPE_LABELS[type as keyof typeof ALERT_TYPE_LABELS]}:{" "}
              {count}
            </span>
          ))}
        </div>
      ) : null}

      {alerts.length === 0 ? (
        <Card>
          <EmptyState message="🎉 Không có cảnh báo nào" />
        </Card>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert, index) => (
            <Link
              key={`${alert.type}-${index}`}
              href={alert.href}
              className={`block rounded-lg border border-slate-200 border-l-4 p-4 hover:bg-slate-50 ${SEVERITY_STYLES[alert.severity]}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {alert.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">{alert.detail}</p>
                </div>
                <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 ring-1 ring-slate-200">
                  {ALERT_TYPE_LABELS[alert.type]}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
