import { z } from "zod";
import { requiredDecimal } from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const paymentMethodSchema = z.enum(["CASH", "BANK_TRANSFER", "OTHER"]);

export const receiptSchema = z.object({
  customerId: z.string().min(1, "Vui lòng chọn khách hàng"),
  receiptNumber: optionalString(100),
  receiptDate: z.string().trim().min(1, "Vui lòng nhập ngày thu"),
  amount: requiredDecimal({ label: "số tiền thu", min: "0.01" }),
  method: paymentMethodSchema.default("BANK_TRANSFER"),
  reference: optionalString(100),
  notes: optionalString(2000),
});
export type ReceiptInput = z.input<typeof receiptSchema>;

export const supplierPaymentSchema = z.object({
  supplierId: z.string().min(1, "Vui lòng chọn nhà cung cấp"),
  paymentNumber: optionalString(100),
  paymentDate: z.string().trim().min(1, "Vui lòng nhập ngày chi"),
  amount: requiredDecimal({ label: "số tiền chi", min: "0.01" }),
  method: paymentMethodSchema.default("BANK_TRANSFER"),
  reference: optionalString(100),
  notes: optionalString(2000),
});
export type SupplierPaymentInput = z.input<typeof supplierPaymentSchema>;

export const allocationRowSchema = z.object({
  invoiceId: z.string().min(1),
  amount: requiredDecimal({ label: "số tiền phân bổ", min: "0.01" }),
});
export const setPaymentAllocationsSchema = z.object({
  allocations: z.array(allocationRowSchema),
});
export type SetPaymentAllocationsInput = z.input<
  typeof setPaymentAllocationsSchema
>;

export const advanceSchema = z.object({
  direction: z.enum(["CUSTOMER_ADVANCE", "SUPPLIER_ADVANCE"]),
  customerId: z.string().optional().or(z.literal("")),
  supplierId: z.string().optional().or(z.literal("")),
  tenderId: z.string().optional().or(z.literal("")),
  advanceNumber: optionalString(100),
  advanceDate: z.string().trim().min(1, "Vui lòng nhập ngày"),
  amount: requiredDecimal({ label: "số tiền tạm ứng", min: "0.01" }),
  method: paymentMethodSchema.default("BANK_TRANSFER"),
  reference: optionalString(100),
  notes: optionalString(2000),
});
export type AdvanceInput = z.input<typeof advanceSchema>;

export const applyAdvanceSchema = z.object({
  salesInvoiceId: z.string().optional().or(z.literal("")),
  supplierInvoiceId: z.string().optional().or(z.literal("")),
  amount: requiredDecimal({ label: "số tiền áp dụng", min: "0.01" }),
});
export type ApplyAdvanceInput = z.input<typeof applyAdvanceSchema>;

export const retentionSchema = z.object({
  salesInvoiceId: z.string().optional().or(z.literal("")),
  description: optionalString(500),
  amount: requiredDecimal({ label: "số tiền giữ lại", min: "0.01" }),
  expectedReleaseDate: z.string().optional().or(z.literal("")),
  notes: optionalString(1000),
});
export type RetentionInput = z.input<typeof retentionSchema>;

export const guaranteeSchema = z.object({
  guaranteeType: z.enum(["BID", "PERFORMANCE", "ADVANCE_REFUND", "WARRANTY"]),
  guaranteeNumber: z.string().trim().min(1, "Vui lòng nhập số bảo lãnh").max(100),
  issuer: optionalString(255),
  amount: requiredDecimal({ label: "giá trị bảo lãnh", min: "0.01" }),
  issueDate: z.string().optional().or(z.literal("")),
  expiryDate: z.string().optional().or(z.literal("")),
  notes: optionalString(1000),
});
export type GuaranteeInput = z.input<typeof guaranteeSchema>;
