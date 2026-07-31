"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { ALLOWED_DOCUMENT_EXTENSIONS } from "@/modules/documents/file-types";
import { Field, FormError, FormSuccess, SubmitButton, inputClass } from "@/components/form";

// Browser-side hint only — the server whitelist is authoritative.
const ACCEPT_ATTRIBUTE = ALLOWED_DOCUMENT_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(",");

export function UploadForm({
  action,
  categories,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  categories: { value: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tải lên chứng từ (PDF, Word, Excel, ảnh — tối đa 20MB)
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="File" htmlFor="doc-file" required className="sm:col-span-1">
          <input
            id="doc-file"
            name="file"
            type="file"
            required
            accept={ACCEPT_ATTRIBUTE}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100"
          />
        </Field>
        <Field label="Phân loại" htmlFor="doc-category">
          <select id="doc-category" name="category" className={inputClass}>
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mô tả" htmlFor="doc-description">
          <input id="doc-description" name="description" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <FormSuccess message={state?.ok ? "Đã tải lên" : undefined} />
        <SubmitButton variant="secondary">Tải lên</SubmitButton>
      </div>
    </form>
  );
}
