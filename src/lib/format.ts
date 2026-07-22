import type { DecimalInput } from "./decimal";
import { d } from "./decimal";

const TIMEZONE = "Asia/Ho_Chi_Minh";

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const value = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(value.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: TIMEZONE,
  }).format(value);
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const value = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(value.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: TIMEZONE,
  }).format(value);
}

/** Display-only money formatting (VND, no decimals). */
export function formatMoney(value: DecimalInput | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(
    Number(d(value).toFixed(0)),
  );
}

/** Display-only quantity formatting (up to 3 decimals). */
export function formatQty(value: DecimalInput | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(
    Number(d(value).toFixed(3)),
  );
}

/** Percent display, e.g. "10%". */
export function formatPercent(value: DecimalInput | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const dec = d(value);
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(Number(dec.toFixed(2)))}%`;
}
