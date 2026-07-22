"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

/** Add a line to a DRAFT purchase order. */
export function OrderItemForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm dòng hàng
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Mã hàng (NCC)" htmlFor="po-itemCode">
          <input id="po-itemCode" name="itemCode" className={inputClass} />
        </Field>
        <Field
          label="Tên hàng hóa"
          htmlFor="po-itemName"
          required
          error={state?.fieldErrors?.itemName}
          className="sm:col-span-3"
        >
          <input id="po-itemName" name="itemName" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Field
          label="ĐVT"
          htmlFor="po-unit"
          required
          error={state?.fieldErrors?.unit}
        >
          <input id="po-unit" name="unit" className={inputClass} />
        </Field>
        <Field
          label="Số lượng"
          htmlFor="po-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input
            id="po-quantity"
            name="quantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field
          label="Đơn giá chưa VAT"
          htmlFor="po-price"
          required
          error={state?.fieldErrors?.unitPriceExcludingTax}
        >
          <input
            id="po-price"
            name="unitPriceExcludingTax"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field
          label="VAT (%)"
          htmlFor="po-taxRate"
          required
          error={state?.fieldErrors?.taxRate}
        >
          <input
            id="po-taxRate"
            name="taxRate"
            inputMode="decimal"
            defaultValue="10"
            className={inputClass}
          />
        </Field>
        <Field label="Đơn giá có VAT" htmlFor="po-priceIncl">
          <input
            id="po-priceIncl"
            name="unitPriceIncludingTax"
            inputMode="decimal"
            className={inputClass}
            placeholder="tự tính"
          />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm dòng hàng</SubmitButton>
      </div>
    </form>
  );
}

export interface AllocationRow {
  tenderItemId: string;
  quantity: string;
}

/** Replace-all allocation editor for one PO line. */
export function AllocationEditor({
  action,
  existing,
  tenderItemOptions,
  lineQuantity,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  existing: AllocationRow[];
  tenderItemOptions: { id: string; label: string }[];
  lineQuantity: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [rows, setRows] = useState<AllocationRow[]>(
    existing.length > 0 ? existing : [{ tenderItemId: "", quantity: "" }],
  );

  return (
    <form action={formAction} className="mt-2 rounded-md bg-slate-50 p-3">
      <p className="mb-2 text-xs font-medium text-slate-500">
        Phân bổ vào dòng thầu (tổng ≤ {lineQuantity})
      </p>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2">
            <select
              name="alloc_tenderItemId"
              value={row.tenderItemId}
              onChange={(event) =>
                setRows((prev) =>
                  prev.map((r, i) =>
                    i === index ? { ...r, tenderItemId: event.target.value } : r,
                  ),
                )
              }
              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
            >
              <option value="">— Chọn dòng thầu —</option>
              {tenderItemOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              name="alloc_quantity"
              value={row.quantity}
              onChange={(event) =>
                setRows((prev) =>
                  prev.map((r, i) =>
                    i === index ? { ...r, quantity: event.target.value } : r,
                  ),
                )
              }
              inputMode="decimal"
              placeholder="SL"
              className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-xs"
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
            setRows((prev) => [...prev, { tenderItemId: "", quantity: "" }])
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
