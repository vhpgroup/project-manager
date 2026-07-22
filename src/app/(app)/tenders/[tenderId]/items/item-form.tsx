"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export interface ItemFormValues {
  tenderLotId?: string | null;
  itemCode?: string;
  itemName?: string;
  description?: string | null;
  contractModel?: string | null;
  approvedAlternativeModel?: string | null;
  brand?: string | null;
  origin?: string | null;
  manufacturer?: string | null;
  specifications?: string | null;
  unit?: string;
  contractQuantity?: string;
  unitPriceExcludingTax?: string;
  taxRate?: string;
  unitPriceIncludingTax?: string;
  deliveryDeadline?: string; // yyyy-mm-dd
  warrantyMonths?: string;
  serialTrackingRequired?: boolean;
}

export function ItemForm({
  action,
  initial,
  lots,
  submitLabel,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  initial?: ItemFormValues;
  lots: { id: string; label: string }[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field
          label="Mã hàng hóa"
          htmlFor="itemCode"
          required
          error={state?.fieldErrors?.itemCode}
        >
          <input
            id="itemCode"
            name="itemCode"
            defaultValue={initial?.itemCode ?? ""}
            className={inputClass}
            placeholder="VD: HH-001"
          />
        </Field>
        <Field
          label="Tên hàng hóa"
          htmlFor="itemName"
          required
          error={state?.fieldErrors?.itemName}
          className="sm:col-span-2"
        >
          <input
            id="itemName"
            name="itemName"
            defaultValue={initial?.itemName ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Lô" htmlFor="tenderLotId">
          <select
            id="tenderLotId"
            name="tenderLotId"
            defaultValue={initial?.tenderLotId ?? ""}
            className={inputClass}
          >
            <option value="">— Không thuộc lô —</option>
            {lots.map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lot.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Model theo hợp đồng" htmlFor="contractModel">
          <input
            id="contractModel"
            name="contractModel"
            defaultValue={initial?.contractModel ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Model thay thế được duyệt" htmlFor="approvedAlternativeModel">
          <input
            id="approvedAlternativeModel"
            name="approvedAlternativeModel"
            defaultValue={initial?.approvedAlternativeModel ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Thương hiệu" htmlFor="brand">
          <input id="brand" name="brand" defaultValue={initial?.brand ?? ""} className={inputClass} />
        </Field>
        <Field label="Xuất xứ" htmlFor="origin">
          <input id="origin" name="origin" defaultValue={initial?.origin ?? ""} className={inputClass} />
        </Field>
        <Field label="Nhà sản xuất" htmlFor="manufacturer">
          <input
            id="manufacturer"
            name="manufacturer"
            defaultValue={initial?.manufacturer ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Thông số kỹ thuật" htmlFor="specifications">
        <textarea
          id="specifications"
          name="specifications"
          rows={3}
          defaultValue={initial?.specifications ?? ""}
          className={inputClass}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field
          label="Đơn vị tính"
          htmlFor="unit"
          required
          error={state?.fieldErrors?.unit}
        >
          <input
            id="unit"
            name="unit"
            defaultValue={initial?.unit ?? ""}
            className={inputClass}
            placeholder="Cái, Bộ, Chiếc…"
          />
        </Field>
        <Field
          label="Số lượng"
          htmlFor="contractQuantity"
          required
          error={state?.fieldErrors?.contractQuantity}
        >
          <input
            id="contractQuantity"
            name="contractQuantity"
            inputMode="decimal"
            defaultValue={initial?.contractQuantity ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="Đơn giá chưa VAT"
          htmlFor="unitPriceExcludingTax"
          required
          error={state?.fieldErrors?.unitPriceExcludingTax}
        >
          <input
            id="unitPriceExcludingTax"
            name="unitPriceExcludingTax"
            inputMode="decimal"
            defaultValue={initial?.unitPriceExcludingTax ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="Thuế suất VAT (%)"
          htmlFor="taxRate"
          required
          error={state?.fieldErrors?.taxRate}
        >
          <input
            id="taxRate"
            name="taxRate"
            inputMode="decimal"
            defaultValue={initial?.taxRate ?? "10"}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field
          label="Đơn giá có VAT (tự tính nếu bỏ trống)"
          htmlFor="unitPriceIncludingTax"
          error={state?.fieldErrors?.unitPriceIncludingTax}
        >
          <input
            id="unitPriceIncludingTax"
            name="unitPriceIncludingTax"
            inputMode="decimal"
            defaultValue={initial?.unitPriceIncludingTax ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Hạn giao hàng" htmlFor="deliveryDeadline">
          <input
            id="deliveryDeadline"
            name="deliveryDeadline"
            type="date"
            defaultValue={initial?.deliveryDeadline ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="Bảo hành (tháng)"
          htmlFor="warrantyMonths"
          error={state?.fieldErrors?.warrantyMonths}
        >
          <input
            id="warrantyMonths"
            name="warrantyMonths"
            inputMode="numeric"
            defaultValue={initial?.warrantyMonths ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Theo dõi serial" htmlFor="serialTrackingRequired">
          <label className="flex h-9 items-center gap-2 text-sm text-slate-600">
            <input
              id="serialTrackingRequired"
              name="serialTrackingRequired"
              type="checkbox"
              defaultChecked={initial?.serialTrackingRequired ?? false}
              className="h-4 w-4 rounded border-slate-300"
            />
            Bắt buộc serial
          </label>
        </Field>
      </div>

      <Field label="Mô tả" htmlFor="description">
        <textarea
          id="description"
          name="description"
          rows={2}
          defaultValue={initial?.description ?? ""}
          className={inputClass}
        />
      </Field>

      <FormError message={state?.error} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
