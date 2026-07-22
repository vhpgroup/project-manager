import { describe, expect, it } from "vitest";
import { AuthorizationError } from "@/lib/errors";
import {
  PERMISSION_CODES,
  ROLE_CODES,
  permissionsForRole,
} from "@/modules/permissions/catalog";
import {
  assertPermission,
  hasPermission,
  type AuthContext,
} from "@/modules/permissions/service";

function contextWith(permissions: string[]): AuthContext {
  return {
    userId: "u1",
    organizationId: "o1",
    email: "test@test.local",
    fullName: "Test",
    roleCodes: ["TEST"],
    permissionCodes: new Set(permissions),
    sessionId: "s1",
  };
}

describe("permission catalog", () => {
  it("ADMIN holds every permission", () => {
    const adminPermissions = permissionsForRole("ADMIN");
    expect(new Set(adminPermissions)).toEqual(new Set(PERMISSION_CODES));
  });

  it("every role resolves to a non-empty, valid permission list", () => {
    for (const role of ROLE_CODES) {
      const permissions = permissionsForRole(role);
      expect(permissions.length).toBeGreaterThan(0);
      for (const permission of permissions) {
        expect(PERMISSION_CODES).toContain(permission);
      }
    }
  });

  it("VIEWER cannot see sensitive finance data or purchase prices", () => {
    const viewer = permissionsForRole("VIEWER");
    expect(viewer).not.toContain("finance.read");
    expect(viewer).not.toContain("purchasing.read");
    expect(viewer).not.toContain("payment.read");
    expect(viewer).not.toContain("cost.read");
    expect(viewer).not.toContain("invoice.read");
  });

  it("PURCHASING sees purchase prices but not profit/debt aggregates", () => {
    const purchasing = permissionsForRole("PURCHASING");
    expect(purchasing).toContain("purchasing.read");
    expect(purchasing).not.toContain("finance.read");
    expect(purchasing).not.toContain("report.finance");
  });

  it("ACCOUNTANT and DIRECTOR hold finance.read", () => {
    expect(permissionsForRole("ACCOUNTANT")).toContain("finance.read");
    expect(permissionsForRole("DIRECTOR")).toContain("finance.read");
  });
});

describe("permission checks", () => {
  it("hasPermission reflects the context set", () => {
    const ctx = contextWith(["tender.read"]);
    expect(hasPermission(ctx, "tender.read")).toBe(true);
    expect(hasPermission(ctx, "finance.read")).toBe(false);
  });

  it("assertPermission throws AuthorizationError when missing", () => {
    const ctx = contextWith(["tender.read"]);
    expect(() => assertPermission(ctx, "tender.read")).not.toThrow();
    expect(() => assertPermission(ctx, "finance.read")).toThrow(
      AuthorizationError,
    );
  });
});
