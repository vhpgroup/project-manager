import { AuthorizationError } from "@/lib/errors";
import type { PermissionCode } from "./catalog";

/**
 * AuthContext is created by the auth guards from a validated session and is
 * passed to every service call. Services must use `organizationId` from this
 * context — never from client input.
 */
export interface AuthContext {
  userId: string;
  organizationId: string;
  email: string;
  fullName: string;
  roleCodes: readonly string[];
  permissionCodes: ReadonlySet<string>;
  sessionId: string;
}

export function hasPermission(
  ctx: AuthContext,
  permission: PermissionCode,
): boolean {
  return ctx.permissionCodes.has(permission);
}

export function hasAnyPermission(
  ctx: AuthContext,
  permissions: readonly PermissionCode[],
): boolean {
  return permissions.some((p) => ctx.permissionCodes.has(p));
}

/** Throw AuthorizationError unless the context holds the permission. */
export function assertPermission(
  ctx: AuthContext,
  permission: PermissionCode,
): void {
  if (!hasPermission(ctx, permission)) {
    throw new AuthorizationError(
      `Bạn không có quyền thực hiện thao tác này (yêu cầu quyền: ${permission})`,
    );
  }
}

export function assertAnyPermission(
  ctx: AuthContext,
  permissions: readonly PermissionCode[],
): void {
  if (!hasAnyPermission(ctx, permissions)) {
    throw new AuthorizationError(
      `Bạn không có quyền thực hiện thao tác này (yêu cầu một trong các quyền: ${permissions.join(", ")})`,
    );
  }
}
