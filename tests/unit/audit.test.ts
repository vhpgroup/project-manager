import { describe, expect, it } from "vitest";
import {
  buildAuditDiff,
  sanitizeAuditData,
} from "@/modules/audit/service";

describe("sanitizeAuditData", () => {
  it("masks sensitive keys at any depth", () => {
    const result = sanitizeAuditData({
      email: "a@b.c",
      passwordHash: "scrypt$...",
      nested: {
        apiKey: "xyz",
        sessionToken: "abc",
        safe: "keep-me",
      },
      list: [{ secretValue: "hidden", name: "visible" }],
    }) as Record<string, unknown>;

    expect(result.email).toBe("a@b.c");
    expect(result.passwordHash).toBe("***");
    const nested = result.nested as Record<string, unknown>;
    expect(nested.apiKey).toBe("***");
    expect(nested.sessionToken).toBe("***");
    expect(nested.safe).toBe("keep-me");
    const first = (result.list as Record<string, unknown>[])[0]!;
    expect(first.secretValue).toBe("***");
    expect(first.name).toBe("visible");
  });

  it("converts dates and bigints to JSON-safe values", () => {
    const result = sanitizeAuditData({
      when: new Date("2026-01-02T03:04:05.000Z"),
      big: 123n,
    }) as Record<string, unknown>;
    expect(result.when).toBe("2026-01-02T03:04:05.000Z");
    expect(result.big).toBe("123");
  });
});

describe("buildAuditDiff", () => {
  it("returns only changed fields", () => {
    const { before, after } = buildAuditDiff(
      { name: "Gói A", quantity: 10, note: "same" },
      { name: "Gói B", quantity: 10, note: "same" },
    );
    expect(before).toEqual({ name: "Gói A" });
    expect(after).toEqual({ name: "Gói B" });
  });

  it("captures added and removed fields as null on the other side", () => {
    const { before, after } = buildAuditDiff(
      { removed: "x" },
      { added: "y" },
    );
    expect(before).toEqual({ removed: "x", added: null });
    expect(after).toEqual({ removed: null, added: "y" });
  });

  it("masks sensitive fields inside diffs", () => {
    const { after } = buildAuditDiff(
      { passwordHash: "old" },
      { passwordHash: "new" },
    );
    // both sides masked to the same value -> not reported as changed
    expect(after).toEqual({});
  });
});
