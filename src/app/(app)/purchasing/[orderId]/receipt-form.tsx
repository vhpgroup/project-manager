"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

/** Create a new DRAFT goods receipt for a confirmed PO. */
export function NewReceiptForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo phiếu nhận hàng
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Số phiếu (tự sinh nếu bỏ trống)" htmlFor="receiptNumber">
          <input id="receiptNumber" name="receiptNumber" className={inputClass} placeholder="GR-2026-…" />
        </Field>
        <Field
          label="Ngày nhận"
          htmlFor="receiptDate"
          required
          error={state?.fieldErrors?.receiptDate}
        >
          <input
            id="receiptDate"
            name="receiptDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Ghi chú" htmlFor="gr-notes">
          <input id="gr-notes" name="notes" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Tạo phiếu nhận (nháp)</SubmitButton>
      </div>
    </form>
  );
}

/** Add one line to a DRAFT receipt: allocation pair + quantity + serials. */
export function ReceiptItemForm({
  action,
  pairOptions,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  pairOptions: { key: string; label: string; serialRequired: boolean }[];
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm dòng nhận
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Dòng mua → dòng thầu" htmlFor="pairKey" required className="sm:col-span-2">
          <select id="pairKey" name="pairKey" className={inputClass}>
            <option value="">— Chọn phân bổ —</option>
            {pairOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số lượng nhận"
          htmlFor="gr-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input
            id="gr-quantity"
            name="quantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      <Field
        label="Danh sách serial (mỗi dòng một serial — chỉ với hàng bắt buộc serial)"
        htmlFor="gr-serials"
        className="mt-3"
      >
        <textarea
          id="gr-serials"
          name="serials"
          rows={3}
          className={inputClass}
          placeholder={"SN-0001\nSN-0002"}
        />
      </Field>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm dòng nhận</SubmitButton>
      </div>
    </form>
  );
}
