"use client";

import { useActionState } from "react";
import { createOrderAction } from "@/modules/purchasing/actions";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function NewOrderForm({
  suppliers,
}: {
  suppliers: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(createOrderAction, undefined);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-4">
      <Field
        label="Nhà cung cấp"
        htmlFor="supplierId"
        required
        error={state?.fieldErrors?.supplierId}
      >
        <select id="supplierId" name="supplierId" className={inputClass}>
          <option value="">— Chọn nhà cung cấp —</option>
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field
          label="Số đơn mua (tự sinh nếu bỏ trống)"
          htmlFor="orderNumber"
          error={state?.fieldErrors?.orderNumber}
        >
          <input id="orderNumber" name="orderNumber" className={inputClass} placeholder="PO-2026-…" />
        </Field>
        <Field
          label="Ngày đặt hàng"
          htmlFor="orderDate"
          required
          error={state?.fieldErrors?.orderDate}
        >
          <input
            id="orderDate"
            name="orderDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Ngày giao dự kiến" htmlFor="expectedDeliveryDate">
          <input
            id="expectedDeliveryDate"
            name="expectedDeliveryDate"
            type="date"
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Điều kiện thanh toán" htmlFor="paymentTerms">
        <textarea
          id="paymentTerms"
          name="paymentTerms"
          rows={2}
          className={inputClass}
        />
      </Field>
      <Field label="Ghi chú" htmlFor="notes">
        <textarea id="notes" name="notes" rows={2} className={inputClass} />
      </Field>

      <FormError message={state?.error} />
      <SubmitButton>Tạo đơn mua (nháp)</SubmitButton>
    </form>
  );
}
