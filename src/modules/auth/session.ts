import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/lib/env";
import type { AuthContext } from "@/modules/permissions/service";
import { hasPermission } from "@/modules/permissions/service";
import type { PermissionCode } from "@/modules/permissions/catalog";
import { validateSession } from "./service";

export const SESSION_COOKIE_NAME = "session";

export async function setSessionCookie(
  token: string,
  expiresAt: Date,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionTokenFromCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

/**
 * Resolve the AuthContext for the current request. Cached per request via
 * React cache so layouts, pages and actions share one session lookup.
 */
export const getAuthContext = cache(
  async (): Promise<AuthContext | null> => {
    const token = await getSessionTokenFromCookie();
    if (!token) return null;
    return validateSession(token);
  },
);

/** For pages/layouts: redirect to /login when unauthenticated. */
export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** For pages: require a permission or redirect to /forbidden. */
export async function requirePermission(
  permission: PermissionCode,
): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, permission)) redirect("/forbidden");
  return ctx;
}

/** Extract request metadata (best-effort) for audit purposes. */
export async function getRequestMeta(): Promise<{
  ip: string | null;
  userAgent: string | null;
}> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for");
  return {
    ip: forwardedFor?.split(",")[0]?.trim() ?? null,
    userAgent: headerStore.get("user-agent"),
  };
}
