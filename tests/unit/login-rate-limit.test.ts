import { beforeEach, describe, expect, it } from "vitest";
import { RateLimitError } from "@/lib/errors";
import {
  assertLoginAllowed,
  clearLoginFailures,
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
  recordLoginFailure,
  resetLoginRateLimiter,
} from "@/modules/auth/rate-limit";

const EMAIL = "user@test.local";
const IP = "203.0.113.7";
const T0 = 1_800_000_000_000; // fixed epoch for determinism

function failTimes(count: number, email = EMAIL, ip: string | null = IP, at = T0) {
  for (let i = 0; i < count; i += 1) {
    recordLoginFailure(email, ip, at + i);
  }
}

describe("login rate limiter", () => {
  beforeEach(() => {
    resetLoginRateLimiter();
  });

  it("allows attempts below the per-email budget", () => {
    failTimes(MAX_FAILURES_PER_EMAIL - 1);
    expect(() => assertLoginAllowed(EMAIL, IP, T0 + 1000)).not.toThrow();
  });

  it("blocks the email once the budget is exhausted", () => {
    failTimes(MAX_FAILURES_PER_EMAIL);
    expect(() => assertLoginAllowed(EMAIL, IP, T0 + 1000)).toThrow(
      RateLimitError,
    );
  });

  it("reports a retry-after within the window", () => {
    failTimes(MAX_FAILURES_PER_EMAIL);
    try {
      assertLoginAllowed(EMAIL, IP, T0 + 60_000);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      const seconds = (error as RateLimitError).retryAfterSeconds;
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(LOGIN_WINDOW_MS / 1000);
    }
  });

  it("frees the email after the window slides past the failures", () => {
    failTimes(MAX_FAILURES_PER_EMAIL);
    expect(() =>
      assertLoginAllowed(EMAIL, IP, T0 + LOGIN_WINDOW_MS + 1000),
    ).not.toThrow();
  });

  it("normalizes email case and whitespace", () => {
    failTimes(MAX_FAILURES_PER_EMAIL, "  USER@Test.Local ");
    expect(() => assertLoginAllowed(EMAIL, null, T0 + 1000)).toThrow(
      RateLimitError,
    );
  });

  it("keeps other emails unaffected", () => {
    failTimes(MAX_FAILURES_PER_EMAIL);
    expect(() =>
      assertLoginAllowed("other@test.local", null, T0 + 1000),
    ).not.toThrow();
  });

  it("clearing on success resets the email budget", () => {
    failTimes(MAX_FAILURES_PER_EMAIL);
    clearLoginFailures(EMAIL);
    expect(() => assertLoginAllowed(EMAIL, null, T0 + 1000)).not.toThrow();
  });

  it("blocks by IP across many emails (account sweep)", () => {
    for (let i = 0; i < MAX_FAILURES_PER_IP; i += 1) {
      recordLoginFailure(`victim-${i}@test.local`, IP, T0 + i);
    }
    // fresh email, same IP → blocked
    expect(() =>
      assertLoginAllowed("fresh@test.local", IP, T0 + 1000),
    ).toThrow(RateLimitError);
    // same email from another IP → allowed
    expect(() =>
      assertLoginAllowed("fresh@test.local", "198.51.100.9", T0 + 1000),
    ).not.toThrow();
  });

  it("a successful login does not reset the IP budget", () => {
    for (let i = 0; i < MAX_FAILURES_PER_IP; i += 1) {
      recordLoginFailure(`victim-${i}@test.local`, IP, T0 + i);
    }
    clearLoginFailures("victim-0@test.local");
    expect(() =>
      assertLoginAllowed("fresh@test.local", IP, T0 + 1000),
    ).toThrow(RateLimitError);
  });

  it("attempts without an IP only count against the email", () => {
    failTimes(MAX_FAILURES_PER_EMAIL - 1, EMAIL, null);
    expect(() => assertLoginAllowed(EMAIL, null, T0 + 1000)).not.toThrow();
    recordLoginFailure(EMAIL, null, T0 + 2000);
    expect(() => assertLoginAllowed(EMAIL, null, T0 + 3000)).toThrow(
      RateLimitError,
    );
  });
});
