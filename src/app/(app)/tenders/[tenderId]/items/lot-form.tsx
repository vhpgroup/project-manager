"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function LotForm({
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
        Thêm lô
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Mã lô" htmlFor="lot-code" required error={state?.fieldErrors?.code}>
          <input id="lot-code" name="code" className={inputClass} placeholder="VD: LO-01" />
        </Field>
        <Field
          label="Tên lô"
          htmlFor="lot-name"
          required
          error={state?.fieldErrors?.name}
          className="sm:col-span-2"
        >
          <input id="lot-name" name="name" className={inputClass} placeholder="VD: Thiết bị chẩn đoán hình ảnh" />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Thêm lô</SubmitButton>
      </div>
    </form>
  );
}
