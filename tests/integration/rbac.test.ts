import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { AuthorizationError } from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/service";
import { createUser, listUsers } from "@/modules/users/service";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";

describe("role-based authorization", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("denies user administration to roles without user.manage", async () => {
    const org = await createTestOrganization();
    const { user: viewer } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewer.id);

    await expect(listUsers(viewerCtx)).rejects.toThrow(AuthorizationError);
    await expect(
      createUser(viewerCtx, {
        email: "new@test.local",
        fullName: "Người mới",
        password: "Password@123",
        roleCodes: ["VIEWER"],
      }),
    ).rejects.toThrow(AuthorizationError);
  });

  it("allows ADMIN to manage users and writes an audit trail", async () => {
    const org = await createTestOrganization();
    const { user: admin } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["ADMIN"],
    });
    const adminCtx = await buildAuthContext(admin.id);

    const created = await createUser(adminCtx, {
      email: "staff@test.local",
      fullName: "Nhân viên mới",
      password: "Password@123",
      roleCodes: ["ACCOUNTANT"],
    });
    expect(created.email).toBe("staff@test.local");
    expect(created.roles.map((r) => r.code)).toEqual(["ACCOUNTANT"]);

    const users = await listUsers(adminCtx);
    expect(users).toHaveLength(2);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "user.create", entityId: created.id },
    });
    expect(audit).not.toBeNull();
    expect(audit!.organizationId).toBe(org.id);
    expect(audit!.userId).toBe(admin.id);
    // Audit payload must never contain password material
    expect(JSON.stringify(audit!.after)).not.toContain("Password@123");
    expect(JSON.stringify(audit!.after)).not.toMatch(/passwordHash/);
  });

  it("role permission expectations hold end-to-end from the database", async () => {
    const org = await createTestOrganization();
    const { user: accountant } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["ACCOUNTANT"],
    });
    const { user: purchasing } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["PURCHASING"],
    });

    const accountantCtx = await buildAuthContext(accountant.id);
    const purchasingCtx = await buildAuthContext(purchasing.id);

    expect(accountantCtx.permissionCodes.has("finance.read")).toBe(true);
    expect(purchasingCtx.permissionCodes.has("purchasing.read")).toBe(true);
    expect(purchasingCtx.permissionCodes.has("finance.read")).toBe(false);
  });

  it("audit writeAuditLog masks sensitive values before persisting", async () => {
    const org = await createTestOrganization();
    const { user } = await createTestUser({
      organizationId: org.id,
      roleCodes: ["ADMIN"],
    });

    await writeAuditLog(
      prisma,
      { userId: user.id, organizationId: org.id },
      {
        action: "test.sensitive",
        entityType: "Test",
        entityId: "t1",
        after: { passwordHash: "super-secret", token: "abc", name: "ok" },
      },
    );

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "test.sensitive" },
    });
    const after = entry.after as Record<string, unknown>;
    expect(after.passwordHash).toBe("***");
    expect(after.token).toBe("***");
    expect(after.name).toBe("ok");
  });
});
