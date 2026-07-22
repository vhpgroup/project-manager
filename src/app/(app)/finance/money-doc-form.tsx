"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

/** Shared create-form for receipts (thu) and supplier payments (chi). */
export function MoneyDocForm({
  action,
  partnerLabel,
  partnerFieldName,
  partners,
  numberLabel,
  dateLabel,
  amountLabel,
  submitLabel,
  numberFieldName,
  dateFieldName,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  partnerLabel: string;
  partnerFieldName: string;
  partners: { id: string; label: string }[];
  numberLabel: string;
  dateLabel: string;
  amountLabel: string;
  submitLabel: string;
  numberFieldName: string;
  dateFieldName: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label={partnerLabel}
          htmlFor="md-partner"
          required
          error={state?.fieldErrors?.[partnerFieldName]}
        >
          <select id="md-partner" name={partnerFieldName} className={inputClass}>
            <option value="">— Chọn —</option>
            {partners.map((partner) => (
              <option key={partner.id} value={partner.id}>
                {partner.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={numberLabel} htmlFor="md-number">
          <input id="md-number" name={numberFieldName} className={inputClass} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label={dateLabel}
          htmlFor="md-date"
          required
          error={state?.fieldErrors?.[dateFieldName]}
        >
          <input
            id="md-date"
            name={dateFieldName}
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field
          label={amountLabel}
          htmlFor="md-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="md-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Hình thức" htmlFor="md-method">
          <select id="md-method" name="method" className={inputClass}>
            <option value="BANK_TRANSFER">Chuyển khoản</option>
            <option value="CASH">Tiền mặt</option>
            <option value="OTHER">Khác</option>
          </select>
        </Field>
        <Field label="Số tham chiếu (UNC…)" htmlFor="md-reference">
          <input id="md-reference" name="reference" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">{submitLabel}</SubmitButton>
    </form>
  );
}
