import type { DbClient } from "@/lib/db";
import type { Prisma } from "@/generated/prisma";
import type { AuthContext } from "@/modules/permissions/service";

/**
 * Audit logging service. Every important mutation writes an audit entry in
 * the SAME transaction as the mutation itself.
 *
 * Security: sensitive values (passwords, tokens, secrets) are masked before
 * being persisted, and only changed fields are stored for updates.
 */

const SENSITIVE_KEY_PATTERN =
  /password|passhash|token|secret|apikey|api_key|credential/i;

const MASK = "***";

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== null
  );
}

/**
 * Deep-sanitize a value for audit storage:
 * - masks values whose key matches the sensitive pattern
 * - converts non-JSON values (Date, Decimal, BigInt) via JSON round-trip
 */
export function sanitizeAuditData(value: unknown): unknown {
  // Round-trip first: Date -> ISO string, Prisma.Decimal -> string (toJSON), etc.
  const jsonSafe: unknown =
    value === undefined
      ? undefined
      : JSON.parse(
          JSON.stringify(value, (_key, v: unknown) =>
            typeof v === "bigint" ? v.toString() : v,
          ),
        );

  function walk(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(walk);
    if (isPlainObject(node)) {
      const out: PlainObject = {};
      for (const [key, val] of Object.entries(node)) {
        out[key] = SENSITIVE_KEY_PATTERN.test(key) ? MASK : walk(val);
      }
      return out;
    }
    return node;
  }

  return walk(jsonSafe);
}

/**
 * Build a minimal before/after diff containing only the fields whose values
 * changed. Inputs should be plain snapshots of the entity.
 */
export function buildAuditDiff(
  before: PlainObject,
  after: PlainObject,
): { before: PlainObject; after: PlainObject } {
  const sanitizedBefore = sanitizeAuditData(before) as PlainObject;
  const sanitizedAfter = sanitizeAuditData(after) as PlainObject;

  const changedBefore: PlainObject = {};
  const changedAfter: PlainObject = {};
  const keys = new Set([
    ...Object.keys(sanitizedBefore),
    ...Object.keys(sanitizedAfter),
  ]);

  for (const key of keys) {
    const b = sanitizedBefore[key];
    const a = sanitizedAfter[key];
    if (JSON.stringify(b) !== JSON.stringify(a)) {
      changedBefore[key] = b ?? null;
      changedAfter[key] = a ?? null;
    }
  }

  return { before: changedBefore, after: changedAfter };
}

export interface AuditEntry {
  action: string; // e.g. "auth.login", "user.create", "tender.confirm"
  entityType: string; // e.g. "User", "Tender"
  entityId: string;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

/**
 * Write an audit log row. Pass the transaction client when the mutation runs
 * inside a transaction so the audit entry commits atomically with it.
 *
 * `ctx` may be null for unauthenticated events (e.g. failed logins).
 */
export async function writeAuditLog(
  db: DbClient,
  ctx: Pick<AuthContext, "userId" | "organizationId"> | null,
  entry: AuditEntry,
): Promise<void> {
  await db.auditLog.create({
    data: {
      organizationId: ctx?.organizationId ?? null,
      userId: ctx?.userId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before:
        entry.before === undefined
          ? undefined
          : (sanitizeAuditData(entry.before) as Prisma.InputJsonValue),
      after:
        entry.after === undefined
          ? undefined
          : (sanitizeAuditData(entry.after) as Prisma.InputJsonValue),
      metadata:
        entry.metadata === undefined
          ? undefined
          : (sanitizeAuditData(entry.metadata) as Prisma.InputJsonValue),
    },
  });
}
