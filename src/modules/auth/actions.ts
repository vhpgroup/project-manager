"use server";

import { redirect } from "next/navigation";
import { isAppError } from "@/lib/errors";
import { loginSchema } from "./validation";
import { authenticateWithPassword, revokeSession } from "./service";
import {
  clearSessionCookie,
  getRequestMeta,
  getSessionTokenFromCookie,
  setSessionCookie,
} from "./session";

export interface LoginFormState {
  error?: string;
}

export async function loginAction(
  _prevState: LoginFormState | undefined,
  formData: FormData,
): Promise<LoginFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Dữ liệu đăng nhập không hợp lệ",
    };
  }

  try {
    const meta = await getRequestMeta();
    const result = await authenticateWithPassword(
      parsed.data.email,
      parsed.data.password,
      meta,
    );
    await setSessionCookie(result.token, result.expiresAt);
  } catch (error) {
    if (isAppError(error)) {
      return { error: error.message };
    }
    console.error("loginAction unexpected error", error);
    return { error: "Đã xảy ra lỗi hệ thống, vui lòng thử lại" };
  }

  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  const token = await getSessionTokenFromCookie();
  if (token) {
    await revokeSession(token);
  }
  await clearSessionCookie();
  redirect("/login");
}
