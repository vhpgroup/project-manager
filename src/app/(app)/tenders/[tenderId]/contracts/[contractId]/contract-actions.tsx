"use client";

import { useActionState, useState, useTransition } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

/** Confirm (xác nhận) button with double-check + error display. */
export function ConfirmButton({
  label,
  action,
}: {
  label: string;
  action: () => Promise<ActionState>;
}) {
  const [error, setError] = useState<string | undefined>();
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          if (!window.confirm(`${label}? Sau khi xác nhận sẽ không sửa trực tiếp được.`)) {
            return;
          }
          startTransition(async () => {
            const result = await action();
            setError(result.error);
          });
        }}
        className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        {isPending ? "Đang xử lý…" : label}
      </button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}

/** Cancellation form requiring a reason. */
export function CancelForm({
  label,
  action,
}: {
  label: string;
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="min-w-64 flex-1">
        <label className="block text-xs font-medium text-slate-600">
          Lý do hủy
        </label>
        <input
          name="reason"
          className={inputClass}
          placeholder="VD: Ký nhầm số liệu, thay bằng bản khác"
        />
      </div>
      <SubmitButton variant="danger">{label}</SubmitButton>
      {state?.error ? (
        <p className="w-full text-xs text-red-600">{state.error}</p>
      ) : null}
    </form>
  );
}

/** New amendment (phụ lục) form. */
export function AmendmentForm({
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
        Tạo phụ lục mới
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field
          label="Số phụ lục"
          htmlFor="amendmentNumber"
          required
          error={state?.fieldErrors?.amendmentNumber}
        >
          <input
            id="amendmentNumber"
            name="amendmentNumber"
            className={inputClass}
            placeholder="VD: PL-01"
          />
        </Field>
        <Field label="Ngày ký" htmlFor="amendment-signedDate">
          <input
            id="amendment-signedDate"
            name="signedDate"
            type="date"
            className={inputClass}
          />
        </Field>
        <Field
          label="Ngày hiệu lực"
          htmlFor="amendment-effectiveDate"
          required
          error={state?.fieldErrors?.effectiveDate}
        >
          <input
            id="amendment-effectiveDate"
            name="effectiveDate"
            type="date"
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Nội dung" htmlFor="amendment-description">
        <input
          id="amendment-description"
          name="description"
          className={inputClass}
          placeholder="VD: Điều chỉnh tăng số lượng theo nhu cầu thực tế"
        />
      </Field>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo phụ lục (nháp)</SubmitButton>
    </form>
  );
}

const CHANGE_TYPES = [
  { value: "QUANTITY", label: "Điều chỉnh số lượng" },
  { value: "UNIT_PRICE", label: "Điều chỉnh đơn giá" },
  { value: "MODEL", label: "Đổi model" },
  { value: "DEADLINE", label: "Đổi thời hạn giao" },
  { value: "PAYMENT_TERMS", label: "Đổi điều kiện thanh toán" },
  { value: "OTHER", label: "Khác" },
] as const;

/** Add a change line to a draft amendment. Inputs adapt to the change type. */
export function AmendmentItemForm({
  action,
  items,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  items: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [changeType, setChangeType] = useState<string>("QUANTITY");
  const needsItem = ["QUANTITY", "UNIT_PRICE", "MODEL", "DEADLINE"].includes(
    changeType,
  );

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm nội dung điều chỉnh
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Loại điều chỉnh" htmlFor="changeType">
          <select
            id="changeType"
            name="changeType"
            value={changeType}
            onChange={(event) => setChangeType(event.target.value)}
            className={inputClass}
          >
            {CHANGE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </Field>
        {needsItem ? (
          <Field
            label="Hàng hóa"
            htmlFor="tenderItemId"
            required
            error={state?.fieldErrors?.tenderItemId}
          >
            <select id="tenderItemId" name="tenderItemId" className={inputClass}>
              <option value="">— Chọn hàng hóa —</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {changeType === "QUANTITY" ? (
          <Field
            label="Số lượng sau điều chỉnh"
            htmlFor="afterQuantity"
            required
            error={state?.fieldErrors?.afterQuantity}
          >
            <input
              id="afterQuantity"
              name="afterQuantity"
              inputMode="decimal"
              className={inputClass}
            />
          </Field>
        ) : null}
        {changeType === "UNIT_PRICE" ? (
          <Field
            label="Đơn giá chưa VAT sau điều chỉnh"
            htmlFor="afterUnitPriceExcludingTax"
            required
            error={state?.fieldErrors?.afterUnitPriceExcludingTax}
          >
            <input
              id="afterUnitPriceExcludingTax"
              name="afterUnitPriceExcludingTax"
              inputMode="decimal"
              className={inputClass}
            />
          </Field>
        ) : null}
        {changeType === "MODEL" ? (
          <Field
            label="Model sau điều chỉnh"
            htmlFor="afterModel"
            required
            error={state?.fieldErrors?.afterModel}
          >
            <input id="afterModel" name="afterModel" className={inputClass} />
          </Field>
        ) : null}
        {changeType === "DEADLINE" ? (
          <Field
            label="Thời hạn giao sau điều chỉnh"
            htmlFor="afterDeliveryDeadline"
            required
            error={state?.fieldErrors?.afterDeliveryDeadline}
          >
            <input
              id="afterDeliveryDeadline"
              name="afterDeliveryDeadline"
              type="date"
              className={inputClass}
            />
          </Field>
        ) : null}
        {changeType === "PAYMENT_TERMS" || changeType === "OTHER" ? (
          <Field
            label="Nội dung sau điều chỉnh"
            htmlFor="afterText"
            className="sm:col-span-3"
          >
            <textarea
              id="afterText"
              name="afterText"
              rows={2}
              className={inputClass}
            />
          </Field>
        ) : null}
      </div>

      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Thêm điều chỉnh</SubmitButton>
    </form>
  );
}
