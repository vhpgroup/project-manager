import { describe, expect, it } from "vitest";
import { generateSessionToken, hashSessionToken } from "@/modules/auth/token";

describe("session tokens", () => {
  it("generates unique, url-safe tokens", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    // 32 bytes base64url ≈ 43 chars
    expect(a.length).toBeGreaterThanOrEqual(42);
  });

  it("hashes deterministically and irreversibly", () => {
    const token = generateSessionToken();
    const hash1 = hashSessionToken(token);
    const hash2 = hashSessionToken(token);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain(token);
    expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    expect(hashSessionToken("other")).not.toBe(hash1);
  });
});
