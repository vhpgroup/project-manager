import type { DbClient } from "@/lib/db";
import {
  PERMISSION_CODES,
  PERMISSION_DESCRIPTIONS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
  permissionsForRole,
} from "./catalog";

/**
 * Sync the code-level permission/role catalog into the database.
 * Idempotent: safe to run on every seed/deploy. Used by prisma/seed.ts and
 * by integration test setup so tests always run against the real matrix.
 */
export async function syncRolesAndPermissions(db: DbClient): Promise<void> {
  // 1. Upsert permissions
  for (const code of PERMISSION_CODES) {
    await db.permission.upsert({
      where: { code },
      create: { code, description: PERMISSION_DESCRIPTIONS[code] },
      update: { description: PERMISSION_DESCRIPTIONS[code] },
    });
  }

  // 2. Upsert roles and their permission assignments
  for (const roleCode of ROLE_CODES) {
    const def = ROLE_DEFINITIONS[roleCode];
    const role = await db.role.upsert({
      where: { code: roleCode },
      create: {
        code: roleCode,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
      update: { name: def.name, description: def.description },
    });

    const wanted = permissionsForRole(roleCode);
    const permissions = await db.permission.findMany({
      where: { code: { in: [...wanted] } },
      select: { id: true },
    });

    // Reset assignments to exactly match the catalog (system roles only).
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({
      data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
    });
  }
}
