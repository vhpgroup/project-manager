import { describe, expect, it } from "vitest";
import { parseDecimalString } from "@/lib/decimal";

describe("parseDecimalString", () => {
  it("parses plain numbers", () => {
    expect(parseDecimalString("1234")!.toString()).toBe("1234");
    expect(parseDecimalString("1234.5")!.toString()).toBe("1234.5");
    expect(parseDecimalString("-12.75")!.toString()).toBe("-12.75");
  });

  it("parses Vietnamese thousand separators", () => {
    expect(parseDecimalString("1.000.000")!.toString()).toBe("1000000");
    expect(parseDecimalString("1.000")!.toString()).toBe("1000");
    expect(parseDecimalString("12.345.678")!.toString()).toBe("12345678");
  });

  it("parses Vietnamese decimal commas", () => {
    expect(parseDecimalString("1000000,5")!.toString()).toBe("1000000.5");
    expect(parseDecimalString("0,25")!.toString()).toBe("0.25");
    expect(parseDecimalString("1.234.567,89")!.toString()).toBe("1234567.89");
  });

  it("parses US-style formatting", () => {
    expect(parseDecimalString("1,000,000.25")!.toString()).toBe("1000000.25");
    expect(parseDecimalString("1,000")!.toString()).toBe("1000");
  });

  it("keeps genuine decimal points that look ambiguous", () => {
    // "0.375" — leading 0 means decimal, not thousands
    expect(parseDecimalString("0.375")!.toString()).toBe("0.375");
    // "1234.567" — group of 4 digits before dot → decimal point
    expect(parseDecimalString("1234.567")!.toString()).toBe("1234.567");
  });

  it("strips whitespace", () => {
    expect(parseDecimalString(" 1 000 000 ")!.toString()).toBe("1000000");
  });

  it("rejects garbage", () => {
    expect(parseDecimalString("")).toBeNull();
    expect(parseDecimalString("abc")).toBeNull();
    expect(parseDecimalString("12a34")).toBeNull();
    expect(parseDecimalString("1.2.3.4a")).toBeNull();
  });
});
