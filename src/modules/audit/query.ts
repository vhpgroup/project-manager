import { prisma } from "@/lib/db";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";

export interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: Date;
  userFullName: string | null;
  userEmail: string | null;
}

export interface AuditLogPage {
  rows: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** Paginated audit log for the current organization (requires audit.read). */
export async function listAuditLogs(
  ctx: AuthContext,
  options: { page?: number; pageSize?: number } = {},
): Promise<AuditLogPage> {
  assertPermission(ctx, "audit.read");

  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));

  const where = { organizationId: ctx.organizationId };
  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    rows: logs.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      before: log.before,
      after: log.after,
      metadata: log.metadata,
      createdAt: log.createdAt,
      userFullName: log.user?.fullName ?? null,
      userEmail: log.user?.email ?? null,
    })),
    total,
    page,
    pageSize,
  };
}
