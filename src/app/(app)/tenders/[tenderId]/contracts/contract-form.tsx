"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, FormSuccess, SubmitButton, inputClass } from "@/components/form";

export interface ContractFormValues {
  contractNumber?: string;
  name?: string | null;
  signedDate?: string;
  effectiveDate?: string;
  expiryDate?: string;
  paymentTerms?: string | null;
  deliveryTerms?: string | null;
  warrantyTerms?: string | null;
  notes?: string | null;
}

export function ContractForm({
  action,
  initial,
  submitLabel,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  initial?: ContractFormValues;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Số hợp đồng"
          htmlFor="contractNumber"
          required
          error={state?.fieldErrors?.contractNumber}
        >
          <input
            id="contractNumber"
            name="contractNumber"
            defaultValue={initial?.contractNumber ?? ""}
            className={inputClass}
            placeholder="VD: HĐ-2026/015"
          />
        </Field>
        <Field label="Tên hợp đồng" htmlFor="contract-name">
          <input
            id="contract-name"
            name="name"
            defaultValue={initial?.name ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Ngày ký" htmlFor="signedDate">
          <input
            id="signedDate"
            name="signedDate"
            type="date"
            defaultValue={initial?.signedDate ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Ngày hiệu lực" htmlFor="effectiveDate">
          <input
            id="effectiveDate"
            name="effectiveDate"
            type="date"
            defaultValue={initial?.effectiveDate ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Ngày hết hạn" htmlFor="expiryDate">
          <input
            id="expiryDate"
            name="expiryDate"
            type="date"
            defaultValue={initial?.expiryDate ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Điều kiện thanh toán" htmlFor="paymentTerms">
        <textarea
          id="paymentTerms"
          name="paymentTerms"
          rows={2}
          defaultValue={initial?.paymentTerms ?? ""}
          className={inputClass}
          placeholder="VD: Tạm ứng 30%, thanh toán 65% sau nghiệm thu, giữ lại 5% bảo hành"
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Điều kiện giao hàng" htmlFor="deliveryTerms">
          <textarea
            id="deliveryTerms"
            name="deliveryTerms"
            rows={2}
            defaultValue={initial?.deliveryTerms ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Điều kiện bảo hành" htmlFor="warrantyTerms">
          <textarea
            id="warrantyTerms"
            name="warrantyTerms"
            rows={2}
            defaultValue={initial?.warrantyTerms ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <FormError message={state?.error} />
      <FormSuccess message={state?.ok ? "Đã lưu thay đổi" : undefined} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
