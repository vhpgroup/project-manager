import { z } from "zod";
import {
  optionalDecimal,
  requiredDecimal,
} from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const salesInvoiceSchema = z.object({
  invoiceNumber: optionalString(100), // auto khi bỏ trống
  invoiceSeries: optionalString(50),
  invoiceDate: z.string().trim().min(1, "Vui lòng nhập ngày hóa đơn"),
  dueDate: z.string().optional().or(z.literal("")),
  notes: optionalString(2000),
});
export type SalesInvoiceInput = z.input<typeof salesInvoiceSchema>;

export const salesInvoiceItemSchema = z.object({
  tenderItemId: z.string().optional().or(z.literal("")),
  description: optionalString(500), // bắt buộc khi không gắn tender item
  unit: optionalString(50),
  quantity: requiredDecimal({ label: "số lượng", min: "0.001" }),
  unitPriceExcludingTax: optionalDecimal({
    label: "đơn giá chưa VAT",
    min: "0",
  }), // trống = giá hiệu lực của dòng thầu
  taxRate: optionalDecimal({ label: "thuế suất VAT", min: "0" }),
  notes: optionalString(500),
});
export type SalesInvoiceItemInput = z.input<typeof salesInvoiceItemSchema>;

export const supplierInvoiceSchema = z.object({
  supplierId: z.string().min(1, "Vui lòng chọn nhà cung cấp"),
  purchaseOrderId: z.string().optional().or(z.literal("")),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập số hóa đơn của nhà cung cấp")
    .max(100),
  invoiceSeries: optionalString(50),
  invoiceDate: z.string().trim().min(1, "Vui lòng nhập ngày hóa đơn"),
  dueDate: z.string().optional().or(z.literal("")),
  notes: optionalString(2000),
});
export type SupplierInvoiceInput = z.input<typeof supplierInvoiceSchema>;

export const supplierInvoiceItemSchema = z.object({
  tenderItemId: z.string().optional().or(z.literal("")),
  description: z.string().trim().min(1, "Vui lòng nhập nội dung").max(500),
  unit: optionalString(50),
  quantity: requiredDecimal({ label: "số lượng", min: "0.001" }),
  unitPriceExcludingTax: requiredDecimal({
    label: "đơn giá chưa VAT",
    min: "0",
  }),
  taxRate: requiredDecimal({ label: "thuế suất VAT", min: "0" }),
});
export type SupplierInvoiceItemInput = z.input<
  typeof supplierInvoiceItemSchema
>;
