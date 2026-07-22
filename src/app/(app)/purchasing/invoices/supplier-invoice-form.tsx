"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function SupplierInvoiceForm({
  action,
  suppliers,
  orders,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  suppliers: { id: string; label: string }[];
  orders: { id: string; supplierId: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [supplierId, setSupplierId] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  const supplierOrders = orders.filter(
    (order) => !supplierId || order.supplierId === supplierId,
  );

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Ghi nhận hóa đơn nhà cung cấp
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Nhà cung cấp"
          htmlFor="pi-supplier"
          required
          error={state?.fieldErrors?.supplierId}
        >
          <select
            id="pi-supplier"
            name="supplierId"
            value={supplierId}
            onChange={(event) => setSupplierId(event.target.value)}
            className={inputClass}
          >
            <option value="">— Chọn nhà cung cấp —</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Đơn mua liên quan" htmlFor="pi-order">
          <select id="pi-order" name="purchaseOrderId" className={inputClass}>
            <option value="">— Không gắn —</option>
            {supplierOrders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Số hóa đơn NCC"
          htmlFor="pi-number"
          required
          error={state?.fieldErrors?.invoiceNumber}
        >
          <input id="pi-number" name="invoiceNumber" className={inputClass} />
        </Field>
        <Field label="Ký hiệu" htmlFor="pi-series">
          <input id="pi-series" name="invoiceSeries" className={inputClass} />
        </Field>
        <Field
          label="Ngày hóa đơn"
          htmlFor="pi-date"
          required
          error={state?.fieldErrors?.invoiceDate}
        >
          <input
            id="pi-date"
            name="invoiceDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Hạn thanh toán" htmlFor="pi-due">
          <input id="pi-due" name="dueDate" type="date" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Ghi nhận hóa đơn (nháp)</SubmitButton>
    </form>
  );
}
