import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { InvalidCredentialsError } from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { verifyPassword } from "./password";
import {
  assertLoginAllowed,
  clearLoginFailures,
  recordLoginFailure,
} from "./rate-limit";
import { generateSessionToken, hashSessionToken } from "./token";

export interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface LoginResult {
  token: string;
  expiresAt: Date;
  userId: string;
}

function sessionTtlMs(): number {
  return getEnv().SESSION_TTL_HOURS * 60 * 60 * 1000;
}

/**
 * Authenticate a user with email + password. On success creates a session and
 * writes an `auth.login` audit entry; on failure writes `auth.login_failed`.
 * Error messages never reveal whether the email exists.
 *
 * Brute-force protection: failed attempts are rate-limited per email and per
 * IP (sliding window). Blocked attempts throw `RateLimitError` before any
 * credential check runs.
 */
export async function authenticateWithPassword(
  email: string,
  password: string,
  meta: RequestMeta = {},
): Promise<LoginResult> {
  const normalizedEmail = email.trim().toLowerCase();
  assertLoginAllowed(normalizedEmail, meta.ip);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  const failLogin = async (reason: string): Promise<never> => {
    recordLoginFailure(normalizedEmail, meta.ip);
    await writeAuditLog(
      prisma,
      user
        ? { userId: user.id, organizationId: user.organizationId }
        : null,
      {
        action: "auth.login_failed",
        entityType: "User",
        entityId: user?.id ?? normalizedEmail,
        metadata: { reason, email: normalizedEmail, ...meta },
      },
    );
    throw new InvalidCredentialsError();
  };

  if (!user || !user.isActive) {
    return failLogin(user ? "user_inactive" : "user_not_found");
  }
  if (!verifyPassword(password, user.passwordHash)) {
    return failLogin("wrong_password");
  }

  clearLoginFailures(normalizedEmail);

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + sessionTtlMs());

  const session = await prisma.session.create({
    data: {
      tokenHash: hashSessionToken(token),
      userId: user.id,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });

  await writeAuditLog(
    prisma,
    { userId: user.id, organizationId: user.organizationId },
    {
      action: "auth.login",
      entityType: "Session",
      entityId: session.id,
      metadata: { ...meta },
    },
  );

  return { token, expiresAt, userId: user.id };
}

/**
 * Validate a raw session token and build the AuthContext used by every
 * service call. Returns null for missing/expired/revoked sessions or
 * deactivated users. Applies sliding expiration.
 */
export async function validateSession(
  token: string,
): Promise<AuthContext | null> {
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        include: {
          roles: {
            include: {
              role: {
                include: {
                  permissions: { include: { permission: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt !== null) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) return null;
  if (!session.user.isActive) return null;

  // Sliding renewal: extend when less than half the TTL remains.
  // lastUsedAt is throttled to at most one write per 5 minutes.
  const ttl = sessionTtlMs();
  const shouldExtend = session.expiresAt.getTime() - now < ttl / 2;
  const shouldTouch =
    now - session.lastUsedAt.getTime() > 5 * 60 * 1000 || shouldExtend;
  if (shouldTouch) {
    await prisma.session.update({
      where: { id: session.id },
      data: {
        lastUsedAt: new Date(now),
        ...(shouldExtend ? { expiresAt: new Date(now + ttl) } : {}),
      },
    });
  }

  const roleCodes = session.user.roles.map((ur) => ur.role.code);
  const permissionCodes = new Set<string>(
    session.user.roles.flatMap((ur) =>
      ur.role.permissions.map((rp) => rp.permission.code),
    ),
  );

  return {
    userId: session.user.id,
    organizationId: session.user.organizationId,
    email: session.user.email,
    fullName: session.user.fullName,
    roleCodes,
    permissionCodes,
    sessionId: session.id,
  };
}

/** Revoke the session belonging to a raw token (logout). Idempotent. */
export async function revokeSession(token: string): Promise<void> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: { select: { id: true, organizationId: true } } },
  });
  if (!session || session.revokedAt !== null) return;

  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });

  await writeAuditLog(
    prisma,
    { userId: session.user.id, organizationId: session.user.organizationId },
    {
      action: "auth.logout",
      entityType: "Session",
      entityId: session.id,
    },
  );
}
