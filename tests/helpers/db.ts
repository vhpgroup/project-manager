import { prisma } from "@/lib/db";
import { hashPassword } from "@/modules/auth/password";
import type { RoleCode } from "@/modules/permissions/catalog";
import type { AuthContext } from "@/modules/permissions/service";
import { syncRolesAndPermissions } from "@/modules/permissions/sync";

/**
 * Shared helpers for integration tests. Tests never depend on execution
 * order: call `ensureRbacSynced()` in beforeAll and `resetBusinessData()`
 * in beforeEach.
 */

let rbacSynced = false;

/** Sync role/permission catalog once per test process (idempotent anyway). */
export async function ensureRbacSynced(): Promise<void> {
  if (rbacSynced) return;
  await syncRolesAndPermissions(prisma);
  rbacSynced = true;
}

/**
 * Truncate business/user data while keeping the RBAC catalog
 * (roles/permissions) intact.
 */
export async function resetBusinessData(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE
      "document_links",
      "documents",
      "cost_allocations",
      "direct_costs",
      "cost_categories",
      "advance_allocations",
      "advances",
      "supplier_payment_allocations",
      "supplier_payments",
      "receipt_allocations",
      "receipts",
      "retentions",
      "guarantees",
      "supplier_invoice_items",
      "supplier_invoices",
      "sales_invoice_items",
      "sales_invoices",
      "acceptance_adjustments",
      "acceptance_items",
      "acceptance_records",
      "customer_return_items",
      "customer_returns",
      "delivery_items",
      "delivery_orders",
      "delivery_plans",
      "serial_movements",
      "serial_numbers",
      "item_movements",
      "supplier_return_items",
      "supplier_returns",
      "goods_receipt_items",
      "goods_receipts",
      "purchase_item_allocations",
      "purchase_order_items",
      "purchase_orders",
      "purchase_plan_items",
      "purchase_plans",
      "supplier_contacts",
      "suppliers",
      "import_batches",
      "contract_amendment_items",
      "contract_amendments",
      "contracts",
      "tender_items",
      "tender_lots",
      "tenders",
      "customer_contacts",
      "customers",
      "audit_logs",
      "sessions",
      "user_roles",
      "users",
      "organizations"
    RESTART IDENTITY CASCADE`,
  );
}

let uniqueCounter = 0;
function unique(prefix: string): string {
  uniqueCounter += 1;
  return `${prefix}-${Date.now()}-${uniqueCounter}`;
}

export async function createTestOrganization(code?: string) {
  return prisma.organization.create({
    data: {
      code: code ?? unique("ORG"),
      name: `Tổ chức kiểm thử ${code ?? ""}`.trim(),
    },
  });
}

export interface CreateTestUserOptions {
  organizationId: string;
  roleCodes: RoleCode[];
  email?: string;
  password?: string;
  fullName?: string;
  isActive?: boolean;
}

export async function createTestUser(options: CreateTestUserOptions) {
  const password = options.password ?? "Test@Password1";
  const email = options.email ?? `${unique("user").toLowerCase()}@test.local`;

  const roles = await prisma.role.findMany({
    where: { code: { in: options.roleCodes } },
    select: { id: true },
  });
  if (roles.length !== options.roleCodes.length) {
    throw new Error(
      `Missing roles in test database: ${options.roleCodes.join(", ")} — did you call ensureRbacSynced()?`,
    );
  }

  const user = await prisma.user.create({
    data: {
      organizationId: options.organizationId,
      email,
      fullName: options.fullName ?? "Người dùng kiểm thử",
      passwordHash: hashPassword(password),
      isActive: options.isActive ?? true,
      roles: { create: roles.map((role) => ({ roleId: role.id })) },
    },
  });

  return { user, password, email };
}

/**
 * Build an AuthContext directly from the database (bypassing the HTTP/session
 * layer) for service-level integration tests.
 */
export async function buildAuthContext(userId: string): Promise<AuthContext> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      roles: {
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      },
    },
  });

  return {
    userId: user.id,
    organizationId: user.organizationId,
    email: user.email,
    fullName: user.fullName,
    roleCodes: user.roles.map((ur) => ur.role.code),
    permissionCodes: new Set(
      user.roles.flatMap((ur) =>
        ur.role.permissions.map((rp) => rp.permission.code),
      ),
    ),
    sessionId: "test-session",
  };
}
