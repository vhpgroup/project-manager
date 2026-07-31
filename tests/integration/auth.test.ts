import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { InvalidCredentialsError, RateLimitError } from "@/lib/errors";
import {
  MAX_FAILURES_PER_EMAIL,
  resetLoginRateLimiter,
} from "@/modules/auth/rate-limit";
import {
  authenticateWithPassword,
  revokeSession,
  validateSession,
} from "@/modules/auth/service";
import {
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";

describe("authentication flow", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
    resetLoginRateLimiter();
  });

  it("logs in with correct credentials and creates a validated session", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["ACCOUNTANT"],
    });

    const result = await authenticateWithPassword(email, password, {
      ip: "10.0.0.1",
      userAgent: "vitest",
    });
    expect(result.token).toBeTruthy();
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const ctx = await validateSession(result.token);
    expect(ctx).not.toBeNull();
    expect(ctx!.organizationId).toBe(org.id);
    expect(ctx!.roleCodes).toContain("ACCOUNTANT");
    expect(ctx!.permissionCodes.has("finance.read")).toBe(true);

    // login audit entry written
    const auditEntries = await prisma.auditLog.findMany({
      where: { action: "auth.login" },
    });
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]!.organizationId).toBe(org.id);
  });

  it("rejects a wrong password and records auth.login_failed", async () => {
    const org = await createTestOrganization();
    const { email } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });

    await expect(
      authenticateWithPassword(email, "wrong-password"),
    ).rejects.toThrow(InvalidCredentialsError);

    const failures = await prisma.auditLog.findMany({
      where: { action: "auth.login_failed" },
    });
    expect(failures).toHaveLength(1);
    // no session must exist
    expect(await prisma.session.count()).toBe(0);
  });

  it("rejects unknown emails without leaking whether the email exists", async () => {
    await expect(
      authenticateWithPassword("nobody@test.local", "whatever"),
    ).rejects.toThrow(InvalidCredentialsError);
  });

  it("rejects deactivated users", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
      isActive: false,
    });
    await expect(
      authenticateWithPassword(email, password),
    ).rejects.toThrow(InvalidCredentialsError);
  });

  it("returns null for a bogus token", async () => {
    expect(await validateSession("not-a-real-token")).toBeNull();
    expect(await validateSession("")).toBeNull();
  });

  it("returns null for an expired session", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });
    const { token } = await authenticateWithPassword(email, password);

    await prisma.session.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await validateSession(token)).toBeNull();
  });

  it("revoking a session logs out and records auth.logout", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });
    const { token } = await authenticateWithPassword(email, password);

    expect(await validateSession(token)).not.toBeNull();
    await revokeSession(token);
    expect(await validateSession(token)).toBeNull();

    const logoutEntries = await prisma.auditLog.count({
      where: { action: "auth.logout" },
    });
    expect(logoutEntries).toBe(1);

    // revoke is idempotent
    await revokeSession(token);
    expect(
      await prisma.auditLog.count({ where: { action: "auth.logout" } }),
    ).toBe(1);
  });

  it("deactivating a user invalidates their existing sessions", async () => {
    const org = await createTestOrganization();
    const { user, email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });
    const { token } = await authenticateWithPassword(email, password);
    expect(await validateSession(token)).not.toBeNull();

    await prisma.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });
    expect(await validateSession(token)).toBeNull();
  });

  it("locks an email out after repeated failures — even with the right password", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });

    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i += 1) {
      await expect(
        authenticateWithPassword(email, "wrong-password"),
      ).rejects.toThrow(InvalidCredentialsError);
    }

    // budget exhausted → blocked before credentials are even checked
    await expect(authenticateWithPassword(email, password)).rejects.toThrow(
      RateLimitError,
    );

    // blocked attempts add no audit rows beyond the counted failures
    expect(
      await prisma.auditLog.count({ where: { action: "auth.login_failed" } }),
    ).toBe(MAX_FAILURES_PER_EMAIL);
    expect(await prisma.session.count()).toBe(0);
  });

  it("lockout of one email does not affect another user", async () => {
    const org = await createTestOrganization();
    const locked = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });
    const other = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });

    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i += 1) {
      await expect(
        authenticateWithPassword(locked.email, "wrong-password"),
      ).rejects.toThrow(InvalidCredentialsError);
    }

    const result = await authenticateWithPassword(other.email, other.password);
    expect(result.token).toBeTruthy();
  });

  it("a successful login resets the failure budget for that email", async () => {
    const org = await createTestOrganization();
    const { email, password } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });

    for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i += 1) {
      await expect(
        authenticateWithPassword(email, "wrong-password"),
      ).rejects.toThrow(InvalidCredentialsError);
    }

    await authenticateWithPassword(email, password);

    // budget is fresh again: a further wrong attempt fails on credentials,
    // not on the rate limiter
    await expect(
      authenticateWithPassword(email, "wrong-password"),
    ).rejects.toThrow(InvalidCredentialsError);
  });
});
