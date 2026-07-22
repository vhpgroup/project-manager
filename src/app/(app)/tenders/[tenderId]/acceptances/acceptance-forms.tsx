"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function AcceptanceRecordForm({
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
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo biên bản nghiệm thu
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Số biên bản (tự sinh)" htmlFor="ac-number">
          <input id="ac-number" name="acceptanceNumber" className={inputClass} placeholder="AC-2026-…" />
        </Field>
        <Field
          label="Ngày nghiệm thu"
          htmlFor="ac-date"
          required
          error={state?.fieldErrors?.acceptanceDate}
        >
          <input
            id="ac-date"
            name="acceptanceDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Nội dung" htmlFor="ac-description">
          <input id="ac-description" name="description" className={inputClass} />
        </Field>
      </div>
      <Field label="Thành phần tham gia" htmlFor="ac-participants">
        <textarea
          id="ac-participants"
          name="participants"
          rows={2}
          className={inputClass}
          placeholder="Đại diện bên A, bên B…"
        />
      </Field>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo biên bản (nháp)</SubmitButton>
    </form>
  );
}

export function AcceptanceItemForm({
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
        Thêm dòng nghiệm thu
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Hàng hóa"
          htmlFor="ai-item"
          required
          error={state?.fieldErrors?.tenderItemId}
          className="sm:col-span-2"
        >
          <select id="ai-item" name="tenderItemId" className={inputClass}>
            <option value="">— Chọn hàng hóa —</option>
            {itemOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="SL nghiệm thu"
          htmlFor="ai-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input
            id="ai-quantity"
            name="quantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field
          label="Đơn giá (trống = giá hợp đồng)"
          htmlFor="ai-price"
          error={state?.fieldErrors?.unitPriceExcludingTax}
        >
          <input
            id="ai-price"
            name="unitPriceExcludingTax"
            inputMode="decimal"
            className={inputClass}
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

export function AdjustmentForm({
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
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo điều chỉnh nghiệm thu
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Hàng hóa"
          htmlFor="adj-item"
          required
          error={state?.fieldErrors?.tenderItemId}
          className="sm:col-span-2"
        >
          <select id="adj-item" name="tenderItemId" className={inputClass}>
            <option value="">— Chọn hàng hóa —</option>
            {itemOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="SL điều chỉnh (âm = giảm)"
          htmlFor="adj-delta"
          required
          error={state?.fieldErrors?.quantityDelta}
        >
          <input
            id="adj-delta"
            name="quantityDelta"
            inputMode="text"
            placeholder="VD: -2"
            className={inputClass}
          />
        </Field>
        <Field
          label="Ngày điều chỉnh"
          htmlFor="adj-date"
          required
          error={state?.fieldErrors?.adjustmentDate}
        >
          <input
            id="adj-date"
            name="adjustmentDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Lý do" htmlFor="adj-reason">
        <input
          id="adj-reason"
          name="reason"
          className={inputClass}
          placeholder="VD: 2 thiết bị không đạt yêu cầu kỹ thuật"
        />
      </Field>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo điều chỉnh (nháp)</SubmitButton>
    </form>
  );
}
