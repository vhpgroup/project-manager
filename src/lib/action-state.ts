import { ZodError } from "zod";
import { isAppError } from "./errors";

/**
 * Shared result shape for form-based server actions. Adapters convert
 * domain/validation errors into user-facing messages; unexpected errors are
 * logged server-side and surfaced generically.
 */
export interface ActionState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

export function actionError(error: unknown): ActionState {
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "_form";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { error: "Dữ liệu chưa hợp lệ", fieldErrors };
  }
  if (isAppError(error)) {
    return { error: error.message };
  }
  console.error("Unexpected action error", error);
  return { error: "Đã xảy ra lỗi hệ thống, vui lòng thử lại" };
}

/** Read a string field from FormData ("" when missing). */
export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
