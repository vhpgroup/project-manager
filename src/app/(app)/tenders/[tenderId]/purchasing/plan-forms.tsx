"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function NewPlanForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo kế hoạch mua mới
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Số kế hoạch (tự sinh nếu bỏ trống)" htmlFor="planNumber">
          <input id="planNumber" name="planNumber" className={inputClass} placeholder="PP-2026-…" />
        </Field>
        <Field label="Tên kế hoạch" htmlFor="plan-name" className="sm:col-span-2">
          <input id="plan-name" name="name" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo kế hoạch (nháp)</SubmitButton>
    </form>
  );
}

export function PlanItemForm({
  action,
  items,
  suppliers,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  items: { id: string; label: string }[];
  suppliers: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm dòng kế hoạch
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Dòng thầu"
          htmlFor="plan-tenderItemId"
          required
          error={state?.fieldErrors?.tenderItemId}
          className="sm:col-span-2"
        >
          <select id="plan-tenderItemId" name="tenderItemId" className={inputClass}>
            <option value="">— Chọn dòng thầu —</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="NCC dự kiến" htmlFor="plan-supplierId">
          <select id="plan-supplierId" name="supplierId" className={inputClass}>
            <option value="">— Chưa xác định —</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="SL kế hoạch"
          htmlFor="plan-quantity"
          required
          error={state?.fieldErrors?.plannedQuantity}
        >
          <input
            id="plan-quantity"
            name="plannedQuantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Đơn giá mua KH (chưa VAT)"
          htmlFor="plan-price"
          required
          error={state?.fieldErrors?.plannedUnitPriceExcludingTax}
        >
          <input
            id="plan-price"
            name="plannedUnitPriceExcludingTax"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field label="Ghi chú" htmlFor="plan-notes" className="sm:col-span-3">
          <input id="plan-notes" name="notes" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Thêm dòng</SubmitButton>
    </form>
  );
}
