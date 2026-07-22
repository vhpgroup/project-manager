import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/errors";
import { getUserById, listUsers, setUserActive } from "@/modules/users/service";
import { listAuditLogs } from "@/modules/audit/query";
import { authenticateWithPassword } from "@/modules/auth/service";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";

/**
 * Multi-tenancy isolation: a user of organization A must never be able to
 * read or mutate organization B's data — even with a direct entity ID.
 */
describe("organization scoping", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("listUsers only returns users of the caller's organization", async () => {
    const orgA = await createTestOrganization("ORG-A");
    const orgB = await createTestOrganization("ORG-B");

    const { user: adminA } = await createTestUser({
      organizationId: orgA.id,
      roleCodes: ["ADMIN"],
    });
    await createTestUser({ organizationId: orgA.id, roleCodes: ["VIEWER"] });
    await createTestUser({ organizationId: orgB.id, roleCodes: ["VIEWER"] });

    const ctxA = await buildAuthContext(adminA.id);
    const users = await listUsers(ctxA);

    expect(users).toHaveLength(2);
    for (const user of users) {
      // every returned user belongs to org A (check via direct lookup)
      const found = await getUserById(ctxA, user.id);
      expect(found.id).toBe(user.id);
    }
  });

  it("cross-organization reads by direct ID are rejected as NotFound", async () => {
    const orgA = await createTestOrganization();
    const orgB = await createTestOrganization();

    const { user: adminA } = await createTestUser({
      organizationId: orgA.id,
      roleCodes: ["ADMIN"],
    });
    const { user: userB } = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["VIEWER"],
    });

    const ctxA = await buildAuthContext(adminA.id);
    await expect(getUserById(ctxA, userB.id)).rejects.toThrow(NotFoundError);
  });

  it("cross-organization mutations by direct ID are rejected", async () => {
    const orgA = await createTestOrganization();
    const orgB = await createTestOrganization();

    const { user: adminA } = await createTestUser({
      organizationId: orgA.id,
      roleCodes: ["ADMIN"],
    });
    const { user: userB } = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["VIEWER"],
    });

    const ctxA = await buildAuthContext(adminA.id);
    await expect(setUserActive(ctxA, userB.id, false)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("audit logs are isolated per organization", async () => {
    const orgA = await createTestOrganization();
    const orgB = await createTestOrganization();

    const adminA = await createTestUser({
      organizationId: orgA.id,
      roleCodes: ["ADMIN"],
    });
    const adminB = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["ADMIN"],
    });

    // generate audit entries in both orgs (logins)
    await authenticateWithPassword(adminA.email, adminA.password);
    await authenticateWithPassword(adminB.email, adminB.password);

    const ctxA = await buildAuthContext(adminA.user.id);
    const logsA = await listAuditLogs(ctxA);

    expect(logsA.rows.length).toBeGreaterThan(0);
    for (const row of logsA.rows) {
      expect(row.userEmail).not.toBe(adminB.email);
    }
  });
});
