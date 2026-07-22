import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/service";
import { hashPassword } from "@/modules/auth/password";
import type { CreateUserInput } from "@/modules/auth/validation";
import { createUserSchema } from "@/modules/auth/validation";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";

/**
 * User administration. All queries are scoped to ctx.organizationId and the
 * password hash never leaves this module.
 */

const SAFE_USER_SELECT = {
  id: true,
  organizationId: true,
  email: true,
  fullName: true,
  phone: true,
  isActive: true,
  createdAt: true,
  roles: { select: { role: { select: { code: true, name: true } } } },
} as const;

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  roles: { code: string; name: string }[];
}

function toSummary(user: {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  roles: { role: { code: string; name: string } }[];
}): UserSummary {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    isActive: user.isActive,
    createdAt: user.createdAt,
    roles: user.roles.map((r) => r.role),
  };
}

export async function listUsers(ctx: AuthContext): Promise<UserSummary[]> {
  assertPermission(ctx, "user.manage");
  const users = await prisma.user.findMany({
    where: { organizationId: ctx.organizationId },
    select: SAFE_USER_SELECT,
    orderBy: { createdAt: "asc" },
  });
  return users.map(toSummary);
}

export async function getUserById(
  ctx: AuthContext,
  userId: string,
): Promise<UserSummary> {
  assertPermission(ctx, "user.manage");
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId: ctx.organizationId },
    select: SAFE_USER_SELECT,
  });
  if (!user) throw new NotFoundError("Người dùng", userId);
  return toSummary(user);
}

export async function createUser(
  ctx: AuthContext,
  input: CreateUserInput,
): Promise<UserSummary> {
  assertPermission(ctx, "user.manage");
  const data = createUserSchema.parse(input);

  const roles = await prisma.role.findMany({
    where: { code: { in: data.roleCodes } },
    select: { id: true, code: true },
  });
  if (roles.length !== data.roleCodes.length) {
    throw new ValidationError("Vai trò không hợp lệ");
  }

  const existing = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError(`Email ${data.email} đã được sử dụng`);
  }

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        organizationId: ctx.organizationId,
        email: data.email,
        fullName: data.fullName,
        phone: data.phone ?? null,
        passwordHash: hashPassword(data.password),
        roles: {
          create: roles.map((role) => ({ roleId: role.id })),
        },
      },
      select: SAFE_USER_SELECT,
    });

    await writeAuditLog(tx, ctx, {
      action: "user.create",
      entityType: "User",
      entityId: created.id,
      after: {
        email: created.email,
        fullName: created.fullName,
        roles: roles.map((r) => r.code),
      },
    });

    return created;
  });

  return toSummary(user);
}

export async function setUserActive(
  ctx: AuthContext,
  userId: string,
  isActive: boolean,
): Promise<void> {
  assertPermission(ctx, "user.manage");
  if (userId === ctx.userId && !isActive) {
    throw new ValidationError("Không thể tự khóa tài khoản của chính mình");
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId: ctx.organizationId },
    select: { id: true, isActive: true, email: true },
  });
  if (!user) throw new NotFoundError("Người dùng", userId);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { isActive },
    });
    // Deactivating a user revokes all their sessions immediately.
    if (!isActive) {
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: isActive ? "user.activate" : "user.deactivate",
      entityType: "User",
      entityId: user.id,
      before: { isActive: user.isActive },
      after: { isActive },
    });
  });
}
