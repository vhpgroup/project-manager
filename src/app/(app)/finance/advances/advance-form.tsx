"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function AdvanceForm({
  action,
  customers,
  suppliers,
  tenders,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  customers: { id: string; label: string }[];
  suppliers: { id: string; label: string }[];
  tenders: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [direction, setDirection] = useState("CUSTOMER_ADVANCE");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Loại tạm ứng" htmlFor="ad-direction">
          <select
            id="ad-direction"
            name="direction"
            value={direction}
            onChange={(event) => setDirection(event.target.value)}
            className={inputClass}
          >
            <option value="CUSTOMER_ADVANCE">Khách hàng ứng trước</option>
            <option value="SUPPLIER_ADVANCE">Ứng trước cho NCC</option>
          </select>
        </Field>
        {direction === "CUSTOMER_ADVANCE" ? (
          <Field
            label="Khách hàng"
            htmlFor="ad-customer"
            required
            error={state?.fieldErrors?.customerId}
          >
            <select id="ad-customer" name="customerId" className={inputClass}>
              <option value="">— Chọn khách hàng —</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.label}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field
            label="Nhà cung cấp"
            htmlFor="ad-supplier"
            required
            error={state?.fieldErrors?.supplierId}
          >
            <select id="ad-supplier" name="supplierId" className={inputClass}>
              <option value="">— Chọn NCC —</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Gói thầu liên quan" htmlFor="ad-tender">
          <select id="ad-tender" name="tenderId" className={inputClass}>
            <option value="">— Không gắn —</option>
            {tenders.map((tender) => (
              <option key={tender.id} value={tender.id}>
                {tender.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Số (tự sinh nếu trống)" htmlFor="ad-number">
          <input id="ad-number" name="advanceNumber" className={inputClass} />
        </Field>
        <Field
          label="Ngày"
          htmlFor="ad-date"
          required
          error={state?.fieldErrors?.advanceDate}
        >
          <input
            id="ad-date"
            name="advanceDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field
          label="Số tiền"
          htmlFor="ad-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="ad-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Hình thức" htmlFor="ad-method">
          <select id="ad-method" name="method" className={inputClass}>
            <option value="BANK_TRANSFER">Chuyển khoản</option>
            <option value="CASH">Tiền mặt</option>
            <option value="OTHER">Khác</option>
          </select>
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Ghi nhận tạm ứng (nháp)</SubmitButton>
    </form>
  );
}

/** Apply an advance to an invoice. */
export function ApplyAdvanceForm({
  action,
  invoiceOptions,
  invoiceFieldName,
  unappliedHint,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  invoiceOptions: { id: string; label: string }[];
  invoiceFieldName: "salesInvoiceId" | "supplierInvoiceId";
  unappliedHint: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Áp tạm ứng vào hóa đơn (còn {unappliedHint})
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Hóa đơn" htmlFor="apply-invoice" required className="sm:col-span-2">
          <select id="apply-invoice" name={invoiceFieldName} className={inputClass}>
            <option value="">— Chọn hóa đơn —</option>
            {invoiceOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Số tiền áp dụng"
          htmlFor="apply-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="apply-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">Áp dụng</SubmitButton>
      </div>
    </form>
  );
}
