"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { SubmitButton } from "@/components/form";

export interface AllocationOption {
  id: string;
  label: string; // "SI-2026-0001 — còn 5.000.000"
}

export interface AllocationRowValue {
  invoiceId: string;
  amount: string;
}

/**
 * Many-to-many allocation editor: rows of (invoice, amount). Used by receipts
 * (sales invoices) and supplier payments (supplier invoices).
 */
export function AllocationEditor({
  action,
  options,
  existing,
  totalHint,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  options: AllocationOption[];
  existing: AllocationRowValue[];
  totalHint: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [rows, setRows] = useState<AllocationRowValue[]>(
    existing.length > 0 ? existing : [{ invoiceId: "", amount: "" }],
  );

  return (
    <form action={formAction} className="rounded-lg bg-slate-50 p-4">
      <p className="mb-2 text-xs font-medium text-slate-500">
        Phân bổ vào hóa đơn (tổng ≤ {totalHint})
      </p>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2">
            <select
              name="alloc_invoiceId"
              value={row.invoiceId}
              onChange={(event) =>
                setRows((prev) =>
                  prev.map((r, i) =>
                    i === index ? { ...r, invoiceId: event.target.value } : r,
                  ),
                )
              }
              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
            >
              <option value="">— Chọn hóa đơn —</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              name="alloc_amount"
              value={row.amount}
              onChange={(event) =>
                setRows((prev) =>
                  prev.map((r, i) =>
                    i === index ? { ...r, amount: event.target.value } : r,
                  ),
                )
              }
              inputMode="decimal"
              placeholder="Số tiền"
              className="w-36 rounded-md border border-slate-300 px-2 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                setRows((prev) =>
                  prev.length > 1 ? prev.filter((_, i) => i !== index) : prev,
                )
              }
              className="shrink-0 text-xs text-red-500 hover:underline"
            >
              Xóa
            </button>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() =>
            setRows((prev) => [...prev, { invoiceId: "", amount: "" }])
          }
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          + Thêm dòng
        </button>
        <SubmitButton variant="secondary">Lưu phân bổ</SubmitButton>
      </div>
      {state?.error ? (
        <p className="mt-2 text-xs text-red-600">{state.error}</p>
      ) : null}
      {state?.ok ? (
        <p className="mt-2 text-xs text-emerald-600">Đã lưu phân bổ</p>
      ) : null}
    </form>
  );
}
