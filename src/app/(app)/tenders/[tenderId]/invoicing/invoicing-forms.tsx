"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function SalesInvoiceForm({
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
        Tạo hóa đơn đầu ra
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Số hóa đơn (tự sinh)" htmlFor="si-number">
          <input id="si-number" name="invoiceNumber" className={inputClass} />
        </Field>
        <Field label="Ký hiệu" htmlFor="si-series">
          <input id="si-series" name="invoiceSeries" className={inputClass} placeholder="1C26TAA" />
        </Field>
        <Field
          label="Ngày hóa đơn"
          htmlFor="si-date"
          required
          error={state?.fieldErrors?.invoiceDate}
        >
          <input
            id="si-date"
            name="invoiceDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Hạn thanh toán" htmlFor="si-due">
          <input id="si-due" name="dueDate" type="date" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo hóa đơn (nháp)</SubmitButton>
    </form>
  );
}

export function RetentionForm({
  action,
  invoiceOptions,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  invoiceOptions: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Ghi nhận khoản giữ lại
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Gắn hóa đơn" htmlFor="rt-invoice" className="sm:col-span-2">
          <select id="rt-invoice" name="salesInvoiceId" className={inputClass}>
            <option value="">— Mức gói thầu —</option>
            {invoiceOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số tiền giữ lại"
          htmlFor="rt-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="rt-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Ngày dự kiến giải tỏa" htmlFor="rt-release">
          <input
            id="rt-release"
            name="expectedReleaseDate"
            type="date"
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Diễn giải" htmlFor="rt-description">
        <input
          id="rt-description"
          name="description"
          className={inputClass}
          placeholder="VD: Giữ 5% chờ hết bảo hành"
        />
      </Field>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Ghi nhận</SubmitButton>
    </form>
  );
}

const GUARANTEE_TYPES = [
  { value: "PERFORMANCE", label: "Bảo lãnh thực hiện HĐ" },
  { value: "ADVANCE_REFUND", label: "Bảo lãnh hoàn tạm ứng" },
  { value: "WARRANTY", label: "Bảo lãnh bảo hành" },
  { value: "BID", label: "Bảo lãnh dự thầu" },
];

export function GuaranteeForm({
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
        Thêm bảo lãnh
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Loại" htmlFor="gu-type">
          <select id="gu-type" name="guaranteeType" className={inputClass}>
            {GUARANTEE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số bảo lãnh"
          htmlFor="gu-number"
          required
          error={state?.fieldErrors?.guaranteeNumber}
        >
          <input id="gu-number" name="guaranteeNumber" className={inputClass} />
        </Field>
        <Field label="Ngân hàng phát hành" htmlFor="gu-issuer">
          <input id="gu-issuer" name="issuer" className={inputClass} />
        </Field>
        <Field
          label="Giá trị"
          htmlFor="gu-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="gu-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Ngày phát hành" htmlFor="gu-issue">
          <input id="gu-issue" name="issueDate" type="date" className={inputClass} />
        </Field>
        <Field label="Ngày hết hạn" htmlFor="gu-expiry">
          <input id="gu-expiry" name="expiryDate" type="date" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Thêm bảo lãnh</SubmitButton>
    </form>
  );
}
