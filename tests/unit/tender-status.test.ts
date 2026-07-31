import { describe, expect, it } from "vitest";
import { InvalidStateError } from "@/lib/errors";
import {
  assertTenderStatusTransition,
  isTenderStatusTransitionAllowed,
  type TenderStatus,
} from "@/modules/tenders/status";

describe("tender status state machine", () => {
  const allowed: Array<[TenderStatus, TenderStatus]> = [
    ["ACTIVE", "COMPLETED"],
    ["ACTIVE", "CANCELLED"],
    ["COMPLETED", "ACTIVE"],
  ];

  const blocked: Array<[TenderStatus, TenderStatus]> = [
    ["CANCELLED", "ACTIVE"],
    ["CANCELLED", "COMPLETED"],
    ["COMPLETED", "CANCELLED"],
  ];

  it.each(allowed)("allows %s → %s", (from, to) => {
    expect(isTenderStatusTransitionAllowed(from, to)).toBe(true);
    expect(() => assertTenderStatusTransition(from, to)).not.toThrow();
  });

  it.each(blocked)("blocks %s → %s", (from, to) => {
    expect(isTenderStatusTransitionAllowed(from, to)).toBe(false);
    expect(() => assertTenderStatusTransition(from, to)).toThrow(
      InvalidStateError,
    );
  });

  it("treats same-status as a no-op", () => {
    expect(() =>
      assertTenderStatusTransition("CANCELLED", "CANCELLED"),
    ).not.toThrow();
  });

  it("explains that CANCELLED is terminal", () => {
    expect(() => assertTenderStatusTransition("CANCELLED", "ACTIVE")).toThrow(
      /trạng thái cuối/,
    );
  });
});
