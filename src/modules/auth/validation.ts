import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ required_error: "Vui lòng nhập email" })
    .trim()
    .toLowerCase()
    .email("Email không hợp lệ"),
  password: z
    .string({ required_error: "Vui lòng nhập mật khẩu" })
    .min(1, "Vui lòng nhập mật khẩu"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email không hợp lệ"),
  fullName: z.string().trim().min(1, "Vui lòng nhập họ tên"),
  password: z.string().min(8, "Mật khẩu tối thiểu 8 ký tự"),
  phone: z.string().trim().optional(),
  roleCodes: z
    .array(z.string())
    .min(1, "Người dùng phải có ít nhất một vai trò"),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
