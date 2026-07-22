import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/modules/auth/password";

describe("password hashing (scrypt)", () => {
  it("hashes and verifies a correct password", () => {
    const hash = hashPassword("S3cret!password");
    expect(hash).not.toContain("S3cret!password");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("S3cret!password", hash)).toBe(true);
  });

  it("rejects a wrong password", () => {
    const hash = hashPassword("correct-password");
    expect(verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("produces unique salts per hash", () => {
    const first = hashPassword("same-password");
    const second = hashPassword("same-password");
    expect(first).not.toBe(second);
    expect(verifyPassword("same-password", first)).toBe(true);
    expect(verifyPassword("same-password", second)).toBe(true);
  });

  it("rejects malformed stored values without throwing", () => {
    expect(verifyPassword("anything", "")).toBe(false);
    expect(verifyPassword("anything", "plaintext")).toBe(false);
    expect(verifyPassword("anything", "bcrypt$something$else")).toBe(false);
    expect(verifyPassword("anything", "scrypt$notanumber$8$1$abc$def")).toBe(
      false,
    );
  });

  it("normalizes unicode (NFKC) so composed and decomposed forms match", () => {
    // "ｅ" (fullwidth) normalizes to "e" under NFKC
    const hash = hashPassword("café́"); // e + combining acute
    expect(verifyPassword("café́", hash)).toBe(true);
  });
});
