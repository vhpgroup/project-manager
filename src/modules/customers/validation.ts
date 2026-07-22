import { z } from "zod";

export const customerSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mã khách hàng")
    .max(50, "Mã khách hàng tối đa 50 ký tự")
    .regex(
      /^[A-Za-z0-9_.-]+$/,
      "Mã khách hàng chỉ gồm chữ, số, gạch ngang, gạch dưới, dấu chấm",
    ),
  name: z.string().trim().min(1, "Vui lòng nhập tên khách hàng").max(255),
  taxCode: z.string().trim().max(20).optional().or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Email không hợp lệ")
    .optional()
    .or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type CustomerInput = z.infer<typeof customerSchema>;

export const customerContactSchema = z.object({
  fullName: z.string().trim().min(1, "Vui lòng nhập họ tên").max(255),
  position: z.string().trim().max(100).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Email không hợp lệ")
    .optional()
    .or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export type CustomerContactInput = z.infer<typeof customerContactSchema>;

/** Normalize optional empty strings to null for persistence. */
export function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
