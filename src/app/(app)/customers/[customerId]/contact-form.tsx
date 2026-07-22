"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function ContactForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm người liên hệ
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Họ tên"
          htmlFor="contact-fullName"
          required
          error={state?.fieldErrors?.fullName}
        >
          <input id="contact-fullName" name="fullName" className={inputClass} />
        </Field>
        <Field label="Chức vụ" htmlFor="contact-position">
          <input id="contact-position" name="position" className={inputClass} />
        </Field>
        <Field label="Điện thoại" htmlFor="contact-phone">
          <input id="contact-phone" name="phone" className={inputClass} />
        </Field>
        <Field label="Email" htmlFor="contact-email" error={state?.fieldErrors?.email}>
          <input id="contact-email" name="email" type="email" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm liên hệ</SubmitButton>
      </div>
    </form>
  );
}
