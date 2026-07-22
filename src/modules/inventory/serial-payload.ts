/**
 * Serial payloads on document lines are stored as a structured JSON string in
 * the line's `notes` column: {"serials": ["SN-1", ...]}. Plain notes stay as
 * plain text. Shared by supplier returns, deliveries and customer returns.
 */
export function serializeSerials(
  serials: string[] | undefined,
  plainNotes: string | undefined,
): string | null {
  const cleaned = (serials ?? []).map((serial) => serial.trim()).filter(Boolean);
  if (cleaned.length > 0) return JSON.stringify({ serials: cleaned });
  const trimmed = plainNotes?.trim();
  return trimmed ? trimmed : null;
}

export function parseSerials(notes: string | null): string[] {
  if (!notes) return [];
  try {
    const parsed: unknown = JSON.parse(notes);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "serials" in parsed &&
      Array.isArray((parsed as { serials: unknown }).serials)
    ) {
      return (parsed as { serials: unknown[] }).serials.filter(
        (value): value is string => typeof value === "string",
      );
    }
  } catch {
    // plain notes — no serials
  }
  return [];
}
