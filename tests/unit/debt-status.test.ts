import { describe, expect, it } from "vitest";
import { d } from "@/lib/decimal";
import {
  agingBucketOf,
  businessToday,
  debtStatusOf,
} from "@/modules/payments/aging";

const TODAY = new Date("2026-07-22T00:00:00.000Z");
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("debtStatusOf", () => {
  it("PAID when outstanding is zero or negative", () => {
    expect(
      debtStatusOf({
        outstanding: d("0"),
        retentionHeld: d("0"),
        dueDate: day("2026-01-01"),
        today: TODAY,
      }),
    ).toBe("PAID");
  });

  it("NOT_DUE without a due date", () => {
    expect(
      debtStatusOf({
        outstanding: d("100"),
        retentionHeld: d("0"),
        dueDate: null,
        today: TODAY,
      }),
    ).toBe("NOT_DUE");
  });

  it("NOT_DUE far before due date; DUE_SOON within 7 days; DUE on the day; OVERDUE after", () => {
    const base = { outstanding: d("100"), retentionHeld: d("0"), today: TODAY };
    expect(debtStatusOf({ ...base, dueDate: day("2026-09-01") })).toBe("NOT_DUE");
    expect(debtStatusOf({ ...base, dueDate: day("2026-07-28") })).toBe("DUE_SOON");
    expect(debtStatusOf({ ...base, dueDate: day("2026-07-22") })).toBe("DUE");
    expect(debtStatusOf({ ...base, dueDate: day("2026-07-21") })).toBe("OVERDUE");
  });

  it("held retention never counts as normal overdue (spec 6.7)", () => {
    // outstanding 100 gồm 100 giữ lại → NOT_DUE dù quá hạn từ lâu
    expect(
      debtStatusOf({
        outstanding: d("100"),
        retentionHeld: d("100"),
        dueDate: day("2026-01-01"),
        today: TODAY,
      }),
    ).toBe("NOT_DUE");
    // outstanding 150, giữ lại 100 → phần 50 vẫn quá hạn
    expect(
      debtStatusOf({
        outstanding: d("150"),
        retentionHeld: d("100"),
        dueDate: day("2026-01-01"),
        today: TODAY,
      }),
    ).toBe("OVERDUE");
  });
});

describe("agingBucketOf", () => {
  it("maps days overdue into buckets", () => {
    expect(agingBucketOf(0)).toBe("current");
    expect(agingBucketOf(1)).toBe("d1_30");
    expect(agingBucketOf(30)).toBe("d1_30");
    expect(agingBucketOf(31)).toBe("d31_60");
    expect(agingBucketOf(60)).toBe("d31_60");
    expect(agingBucketOf(61)).toBe("d61_90");
    expect(agingBucketOf(91)).toBe("d90_plus");
  });
});

describe("businessToday", () => {
  it("converts to Asia/Ho_Chi_Minh date at UTC midnight", () => {
    // 2026-07-21 18:30 UTC = 2026-07-22 01:30 VN → ngày VN là 22
    expect(
      businessToday(new Date("2026-07-21T18:30:00.000Z")).toISOString(),
    ).toBe("2026-07-22T00:00:00.000Z");
    // 2026-07-21 16:00 UTC = 23:00 VN cùng ngày 21
    expect(
      businessToday(new Date("2026-07-21T16:00:00.000Z")).toISOString(),
    ).toBe("2026-07-21T00:00:00.000Z");
  });
});
