"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import {
  Field,
  FormError,
  SubmitButton,
  inputClass,
} from "@/components/form";

export interface TenderFormOption {
  id: string;
  label: string;
}

export interface TenderFormValues {
  code?: string;
  name?: string;
  description?: string | null;
  customerId?: string;
  managerId?: string | null;
  awardDecisionNumber?: string | null;
  awardDate?: string | null; // yyyy-mm-dd
  notes?: string | null;
}

export function TenderForm({
  action,
  initial,
  customers,
  managers,
  submitLabel,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  initial?: TenderFormValues;
  customers: TenderFormOption[];
  managers: TenderFormOption[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Mã gói thầu"
          htmlFor="code"
          required
          error={state?.fieldErrors?.code}
        >
          <input
            id="code"
            name="code"
            defaultValue={initial?.code ?? ""}
            className={inputClass}
            placeholder="VD: GT-2026-001"
          />
        </Field>
        <Field
          label="Khách hàng (chủ đầu tư)"
          htmlFor="customerId"
          required
          error={state?.fieldErrors?.customerId}
        >
          <select
            id="customerId"
            name="customerId"
            defaultValue={initial?.customerId ?? ""}
            className={inputClass}
          >
            <option value="">— Chọn khách hàng —</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        label="Tên gói thầu"
        htmlFor="name"
        required
        error={state?.fieldErrors?.name}
      >
        <input
          id="name"
          name="name"
          defaultValue={initial?.name ?? ""}
          className={inputClass}
          placeholder="VD: Cung cấp thiết bị y tế năm 2026"
        />
      </Field>

      <Field label="Mô tả" htmlFor="description" error={state?.fieldErrors?.description}>
        <textarea
          id="description"
          name="description"
          rows={2}
          defaultValue={initial?.description ?? ""}
          className={inputClass}
        />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Người phụ trách" htmlFor="managerId">
          <select
            id="managerId"
            name="managerId"
            defaultValue={initial?.managerId ?? ""}
            className={inputClass}
          >
            <option value="">— Chưa phân công —</option>
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>
                {manager.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số quyết định trúng thầu"
          htmlFor="awardDecisionNumber"
          error={state?.fieldErrors?.awardDecisionNumber}
        >
          <input
            id="awardDecisionNumber"
            name="awardDecisionNumber"
            defaultValue={initial?.awardDecisionNumber ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Ngày trúng thầu" htmlFor="awardDate">
          <input
            id="awardDate"
            name="awardDate"
            type="date"
            defaultValue={initial?.awardDate ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Ghi chú" htmlFor="notes" error={state?.fieldErrors?.notes}>
        <textarea
          id="notes"
          name="notes"
          rows={2}
          defaultValue={initial?.notes ?? ""}
          className={inputClass}
        />
      </Field>

      <FormError message={state?.error} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
