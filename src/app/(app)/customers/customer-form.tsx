"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, FormSuccess, SubmitButton, inputClass } from "@/components/form";

export interface CustomerFormValues {
  code?: string;
  name?: string;
  taxCode?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

export function CustomerForm({
  action,
  initial,
  submitLabel,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  initial?: CustomerFormValues;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Mã khách hàng"
          htmlFor="code"
          required
          error={state?.fieldErrors?.code}
        >
          <input
            id="code"
            name="code"
            defaultValue={initial?.code ?? ""}
            className={inputClass}
            placeholder="VD: KH-BVDK-HN"
          />
        </Field>
        <Field
          label="Mã số thuế"
          htmlFor="taxCode"
          error={state?.fieldErrors?.taxCode}
        >
          <input
            id="taxCode"
            name="taxCode"
            defaultValue={initial?.taxCode ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <Field
        label="Tên khách hàng"
        htmlFor="name"
        required
        error={state?.fieldErrors?.name}
      >
        <input
          id="name"
          name="name"
          defaultValue={initial?.name ?? ""}
          className={inputClass}
          placeholder="VD: Bệnh viện Đa khoa Hà Nội"
        />
      </Field>
      <Field label="Địa chỉ" htmlFor="address" error={state?.fieldErrors?.address}>
        <input
          id="address"
          name="address"
          defaultValue={initial?.address ?? ""}
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Điện thoại" htmlFor="phone" error={state?.fieldErrors?.phone}>
          <input
            id="phone"
            name="phone"
            defaultValue={initial?.phone ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Email" htmlFor="email" error={state?.fieldErrors?.email}>
          <input
            id="email"
            name="email"
            type="email"
            defaultValue={initial?.email ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Ghi chú" htmlFor="notes" error={state?.fieldErrors?.notes}>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={initial?.notes ?? ""}
          className={inputClass}
        />
      </Field>

      <FormError message={state?.error} />
      <FormSuccess message={state?.ok ? "Đã lưu thay đổi" : undefined} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
