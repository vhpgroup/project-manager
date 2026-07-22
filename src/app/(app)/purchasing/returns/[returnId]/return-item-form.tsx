"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function ReturnItemForm({
  action,
  itemOptions,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  itemOptions: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm dòng trả
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field
          label="Hàng hóa (đang giữ cho gói)"
          htmlFor="ret-tenderItemId"
          required
          error={state?.fieldErrors?.tenderItemId}
          className="sm:col-span-2"
        >
          <select id="ret-tenderItemId" name="tenderItemId" className={inputClass}>
            <option value="">— Chọn hàng hóa —</option>
            {itemOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số lượng trả"
          htmlFor="ret-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input
            id="ret-quantity"
            name="quantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      <Field
        label="Serial trả lại (mỗi dòng một serial — chỉ với hàng bắt buộc serial)"
        htmlFor="ret-serials"
        className="mt-3"
      >
        <textarea
          id="ret-serials"
          name="serials"
          rows={3}
          className={inputClass}
        />
      </Field>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm dòng trả</SubmitButton>
      </div>
    </form>
  );
}
