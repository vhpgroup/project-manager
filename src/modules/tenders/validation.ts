import { z } from "zod";
import { parseDecimalString, type Decimal } from "@/lib/decimal";

interface DecimalFieldOptions {
  label: string;
  min?: string; // inclusive lower bound as decimal string
  allowNegative?: boolean;
}

function buildDecimalField(options: DecimalFieldOptions, optional: boolean) {
  return z
    .union([z.string(), z.number()])
    .optional()
    .transform((value, ctx): Decimal | null => {
      const raw =
        value === undefined ? "" : typeof value === "number" ? String(value) : value;
      if (raw.trim() === "") {
        if (optional) return null;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Vui lòng nhập ${options.label}`,
        });
        return z.NEVER;
      }
      const parsed = parseDecimalString(raw);
      if (parsed === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${options.label} không phải là số hợp lệ`,
        });
        return z.NEVER;
      }
      if (!options.allowNegative && parsed.isNegative()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${options.label} không được âm`,
        });
        return z.NEVER;
      }
      if (options.min !== undefined && parsed.lessThan(options.min)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${options.label} phải ≥ ${options.min}`,
        });
        return z.NEVER;
      }
      return parsed;
    });
}

/** Required decimal input (forms/Excel) — output type is Decimal. */
export function requiredDecimal(options: DecimalFieldOptions) {
  return buildDecimalField(options, false).transform((value, ctx): Decimal => {
    if (value === null) {
      // unreachable: non-optional builder already rejects empty values
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Vui lòng nhập ${options.label}`,
      });
      return z.NEVER;
    }
    return value;
  });
}

/** Optional decimal input — output type is Decimal | null. */
export function optionalDecimal(options: DecimalFieldOptions) {
  return buildDecimalField(options, true);
}

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const tenderSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mã gói thầu")
    .max(100, "Mã gói thầu tối đa 100 ký tự"),
  name: z.string().trim().min(1, "Vui lòng nhập tên gói thầu").max(500),
  description: optionalString(2000),
  customerId: z.string().min(1, "Vui lòng chọn khách hàng"),
  managerId: z.string().optional().or(z.literal("")),
  awardDecisionNumber: optionalString(100),
  awardDate: z.string().optional().or(z.literal("")), // ISO date (yyyy-mm-dd)
  notes: optionalString(2000),
});

export type TenderInput = z.infer<typeof tenderSchema>;

export const tenderStatusSchema = z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]);

export const tenderLotSchema = z.object({
  code: z.string().trim().min(1, "Vui lòng nhập mã lô").max(50),
  name: z.string().trim().min(1, "Vui lòng nhập tên lô").max(255),
  description: optionalString(1000),
});

export type TenderLotInput = z.infer<typeof tenderLotSchema>;

export const tenderItemSchema = z.object({
  tenderLotId: z.string().optional().or(z.literal("")),
  itemCode: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mã hàng hóa")
    .max(100, "Mã hàng hóa tối đa 100 ký tự"),
  itemName: z.string().trim().min(1, "Vui lòng nhập tên hàng hóa").max(500),
  description: optionalString(2000),
  contractModel: optionalString(255),
  approvedAlternativeModel: optionalString(255),
  brand: optionalString(255),
  origin: optionalString(255),
  manufacturer: optionalString(255),
  specifications: optionalString(4000),
  unit: z.string().trim().min(1, "Vui lòng nhập đơn vị tính").max(50),
  contractQuantity: requiredDecimal({ label: "số lượng", min: "0.001" }),
  unitPriceExcludingTax: requiredDecimal({
    label: "đơn giá chưa VAT",
    min: "0",
  }),
  taxRate: requiredDecimal({ label: "thuế suất VAT", min: "0" }),
  unitPriceIncludingTax: optionalDecimal({
    label: "đơn giá có VAT",
    min: "0",
  }),
  deliveryDeadline: z.string().optional().or(z.literal("")),
  warrantyMonths: z
    .union([z.string(), z.number()])
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === "" || value === null) return null;
      const num = typeof value === "number" ? value : Number(value.trim());
      if (!Number.isInteger(num) || num < 0 || num > 600) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Thời gian bảo hành (tháng) không hợp lệ",
        });
        return z.NEVER;
      }
      return num;
    }),
  serialTrackingRequired: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((value) => value === true || value === "true" || value === "on"),
});

/** Raw (pre-parse) input shape — what forms/actions provide. */
export type TenderItemInput = z.input<typeof tenderItemSchema>;
/** Parsed shape — decimals converted, used inside services. */
export type TenderItemData = z.output<typeof tenderItemSchema>;

/** Parse an optional ISO date string (yyyy-mm-dd) to a Date or null. */
export function parseDateInput(value: string | undefined): Date | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}
