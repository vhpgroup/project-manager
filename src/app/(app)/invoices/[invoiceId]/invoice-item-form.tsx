"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

/** Line form shared by sales & supplier invoice details. */
export function InvoiceItemForm({
  action,
  itemOptions,
  requireDescription,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  itemOptions: { id: string; label: string }[];
  requireDescription?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm dòng hóa đơn
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Gắn dòng thầu (giá tự lấy theo hợp đồng)" htmlFor="ii-item">
          <select id="ii-item" name="tenderItemId" className={inputClass}>
            <option value="">— Không gắn —</option>
            {itemOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={requireDescription ? "Nội dung (bắt buộc)" : "Nội dung (tự sinh nếu gắn dòng thầu)"}
          htmlFor="ii-description"
          error={state?.fieldErrors?.description}
        >
          <input id="ii-description" name="description" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="ĐVT" htmlFor="ii-unit">
          <input id="ii-unit" name="unit" className={inputClass} />
        </Field>
        <Field
          label="Số lượng"
          htmlFor="ii-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input id="ii-quantity" name="quantity" inputMode="decimal" className={inputClass} />
        </Field>
        <Field
          label="Đơn giá chưa VAT"
          htmlFor="ii-price"
          error={state?.fieldErrors?.unitPriceExcludingTax}
        >
          <input
            id="ii-price"
            name="unitPriceExcludingTax"
            inputMode="decimal"
            className={inputClass}
            placeholder="theo hợp đồng nếu trống"
          />
        </Field>
        <Field
          label="VAT (%)"
          htmlFor="ii-tax"
          error={state?.fieldErrors?.taxRate}
        >
          <input
            id="ii-tax"
            name="taxRate"
            inputMode="decimal"
            className={inputClass}
            placeholder="theo hợp đồng nếu trống"
          />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm dòng</SubmitButton>
      </div>
    </form>
  );
}
