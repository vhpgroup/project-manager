import { z } from "zod";
import {
  optionalDecimal,
  requiredDecimal,
} from "@/modules/tenders/validation";
import { parseDecimalString, type Decimal } from "@/lib/decimal";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const acceptanceRecordSchema = z.object({
  acceptanceNumber: optionalString(100),
  acceptanceDate: z.string().trim().min(1, "Vui lòng nhập ngày nghiệm thu"),
  description: optionalString(2000),
  participants: optionalString(2000),
});
export type AcceptanceRecordInput = z.input<typeof acceptanceRecordSchema>;

export const acceptanceItemSchema = z.object({
  tenderItemId: z.string().min(1, "Vui lòng chọn hàng hóa"),
  quantity: requiredDecimal({ label: "số lượng nghiệm thu", min: "0.001" }),
  // Blank = use the current effective contract price.
  unitPriceExcludingTax: optionalDecimal({
    label: "đơn giá nghiệm thu (chưa VAT)",
    min: "0",
  }),
  notes: optionalString(500),
});
export type AcceptanceItemInput = z.input<typeof acceptanceItemSchema>;

/** Signed decimal for adjustment deltas (negative = điều chỉnh giảm). */
function signedDecimal(label: string) {
  return z
    .union([z.string(), z.number()])
    .transform((value, ctx): Decimal => {
      const raw = typeof value === "number" ? String(value) : value;
      if (raw.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Vui lòng nhập ${label}`,
        });
        return z.NEVER;
      }
      const parsed = parseDecimalString(raw);
      if (parsed === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} không phải là số hợp lệ`,
        });
        return z.NEVER;
      }
      if (parsed.isZero()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} phải khác 0`,
        });
        return z.NEVER;
      }
      return parsed;
    });
}

export const acceptanceAdjustmentSchema = z.object({
  tenderItemId: z.string().min(1, "Vui lòng chọn hàng hóa"),
  adjustmentNumber: optionalString(100),
  adjustmentDate: z.string().trim().min(1, "Vui lòng nhập ngày điều chỉnh"),
  quantityDelta: signedDecimal("số lượng điều chỉnh (âm = giảm)"),
  reason: optionalString(1000),
});
export type AcceptanceAdjustmentInput = z.input<
  typeof acceptanceAdjustmentSchema
>;
