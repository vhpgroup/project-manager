import type { Prisma } from "@/generated/prisma";

/**
 * Business document numbering: "{PREFIX}-{YYYY}-{0001}" per organization.
 *
 * Concurrency: `nextDocumentNumber` MUST run inside the same transaction that
 * inserts the document. It first takes a Postgres transaction-scoped advisory
 * lock keyed by (organizationId, prefix), then counts existing documents.
 * The lock is released automatically at COMMIT/ROLLBACK, so the whole
 * count → insert window is serialized per (organization, prefix) and two
 * concurrent requests can no longer draw the same number. The
 * `@@unique([organizationId, <number>])` constraint remains the final guard
 * (e.g. for user-provided numbers, which bypass this helper).
 *
 * Note: requires READ COMMITTED isolation (the Postgres/Prisma default) so
 * the count sees rows committed by the transaction we just waited on.
 */
export function formatDocumentNumber(
  prefix: string,
  year: number,
  sequence: number,
): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
  prefix: string,
  countThisYear: (yearStart: Date, yearEnd: Date) => Promise<number>,
  now = new Date(),
): Promise<string> {
  // hashtext() maps both keys onto int4; a hash collision merely
  // over-serializes two unrelated sequences — never a correctness issue.
  // $executeRaw (not $queryRaw): the function returns `void`, which the
  // client cannot deserialize as a result column.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}), hashtext(${prefix}))`;

  const year = now.getFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
  const existing = await countThisYear(yearStart, yearEnd);
  return formatDocumentNumber(prefix, year, existing + 1);
}
