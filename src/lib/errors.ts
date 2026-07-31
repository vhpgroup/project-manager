/**
 * Application error hierarchy. Services throw these; adapters (server actions,
 * route handlers) translate them into user-facing messages / HTTP statuses.
 */

export type AppErrorCode =
  | "AUTHENTICATION_REQUIRED"
  | "INVALID_CREDENTIALS"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CONFLICT"
  | "INVALID_STATE"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(
    code: AppErrorCode,
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Yêu cầu đăng nhập") {
    super("AUTHENTICATION_REQUIRED", message, 401);
  }
}

export class InvalidCredentialsError extends AppError {
  constructor(message = "Email hoặc mật khẩu không đúng") {
    super("INVALID_CREDENTIALS", message, 401);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "Bạn không có quyền thực hiện thao tác này") {
    super("FORBIDDEN", message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(entity: string, id?: string) {
    super(
      "NOT_FOUND",
      id ? `${entity} không tồn tại (id: ${id})` : `${entity} không tồn tại`,
      404,
    );
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super("VALIDATION_FAILED", message, 422, details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super("CONFLICT", message, 409, details);
  }
}

/**
 * Invalid document lifecycle transition (e.g. editing a CONFIRMED document).
 */
export class InvalidStateError extends AppError {
  constructor(message: string, details?: unknown) {
    super("INVALID_STATE", message, 409, details);
  }
}

/**
 * Too many attempts in a time window (e.g. repeated failed logins).
 * `retryAfterSeconds` tells the caller how long to back off.
 */
export class RateLimitError extends AppError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message?: string) {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    super(
      "RATE_LIMITED",
      message ??
        `Quá nhiều lần thử không thành công. Vui lòng thử lại sau ${minutes} phút.`,
      429,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
