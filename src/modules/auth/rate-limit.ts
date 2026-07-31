import { RateLimitError } from "@/lib/errors";

/**
 * In-process sliding-window rate limiter for login attempts.
 *
 * Failed attempts are tracked per normalized email AND per client IP; either
 * bucket filling up blocks further attempts for the rest of its window.
 * A successful login clears the email bucket (the IP bucket keeps counting —
 * one valid account must not reset an attacker sweeping many accounts).
 *
 * Deployment note: the app ships as a single standalone container (modular
 * monolith), so process-local state is effective. A restart only relaxes the
 * limit — never blocks a legitimate user. If the app ever scales to multiple
 * replicas, move this state to Postgres/Redis behind the same interface.
 *
 * Blocked attempts intentionally do NOT write audit rows: the limiter fields
 * unauthenticated floods, and one row per blocked request would turn the
 * audit log itself into the flood target. The 5 failures that trip the
 * limiter are already audited by `authenticateWithPassword`.
 */

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 20;

/** Failure timestamps (ms) within the current window, keyed by scope. */
const failures = new Map<string, number[]>();

function emailKey(email: string): string {
  return `email:${email.trim().toLowerCase()}`;
}

function ipKey(ip: string): string {
  return `ip:${ip}`;
}

function pruned(key: string, now: number): number[] {
  const kept = (failures.get(key) ?? []).filter(
    (at) => now - at < LOGIN_WINDOW_MS,
  );
  if (kept.length === 0) {
    failures.delete(key);
  } else {
    failures.set(key, kept);
  }
  return kept;
}

function retryAfterSeconds(recent: number[], now: number): number {
  const oldest = recent[0];
  if (oldest === undefined) return 0;
  return Math.max(1, Math.ceil((oldest + LOGIN_WINDOW_MS - now) / 1000));
}

/**
 * Throws `RateLimitError` when the email or IP bucket is already full.
 * Call before verifying credentials so blocked attempts cost nothing.
 */
export function assertLoginAllowed(
  email: string,
  ip?: string | null,
  now = Date.now(),
): void {
  const byEmail = pruned(emailKey(email), now);
  if (byEmail.length >= MAX_FAILURES_PER_EMAIL) {
    throw new RateLimitError(retryAfterSeconds(byEmail, now));
  }
  if (ip) {
    const byIp = pruned(ipKey(ip), now);
    if (byIp.length >= MAX_FAILURES_PER_IP) {
      throw new RateLimitError(retryAfterSeconds(byIp, now));
    }
  }
}

/** Record one failed attempt against both scopes. */
export function recordLoginFailure(
  email: string,
  ip?: string | null,
  now = Date.now(),
): void {
  const keys = [emailKey(email), ...(ip ? [ipKey(ip)] : [])];
  for (const key of keys) {
    failures.set(key, [...pruned(key, now), now]);
  }
}

/** A successful login clears the email bucket only (see module doc). */
export function clearLoginFailures(email: string): void {
  failures.delete(emailKey(email));
}

/** Test hook: wipe all limiter state. */
export function resetLoginRateLimiter(): void {
  failures.clear();
}
