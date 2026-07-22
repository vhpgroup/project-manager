/**
 * Business document numbering: "{PREFIX}-{YYYY}-{0001}" per organization.
 *
 * Callers pass a `count` function that counts existing documents of that type
 * for the organization in the given year; the unique constraint on the
 * document number is the final guard (services retry once on conflict).
 */
export function formatDocumentNumber(
  prefix: string,
  year: number,
  sequence: number,
): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export async function nextDocumentNumber(
  prefix: string,
  countThisYear: (yearStart: Date, yearEnd: Date) => Promise<number>,
  now = new Date(),
): Promise<string> {
  const year = now.getFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
  const existing = await countThisYear(yearStart, yearEnd);
  return formatDocumentNumber(prefix, year, existing + 1);
}
