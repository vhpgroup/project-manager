import { describe, expect, it } from "vitest";
import { d } from "@/lib/decimal";
import { purchasingStatusOf } from "@/modules/tenders/reconciliation";
import { formatDocumentNumber } from "@/lib/document-number";
import {
  emptySummary,
  netDelivered,
  netReceived,
  onHand,
} from "@/modules/inventory/stock";

describe("purchasingStatusOf", () => {
  const qty = d("10");

  it("NOT_ORDERED when nothing ordered", () => {
    expect(purchasingStatusOf(qty, d("0"), d("0"))).toBe("NOT_ORDERED");
  });

  it("PARTIALLY_ORDERED when ordered < effective", () => {
    expect(purchasingStatusOf(qty, d("4"), d("0"))).toBe("PARTIALLY_ORDERED");
  });

  it("FULLY_ORDERED when ordered >= effective, nothing received", () => {
    expect(purchasingStatusOf(qty, d("10"), d("0"))).toBe("FULLY_ORDERED");
    expect(purchasingStatusOf(qty, d("12"), d("0"))).toBe("FULLY_ORDERED");
  });

  it("PARTIALLY_RECEIVED once some quantity arrives", () => {
    expect(purchasingStatusOf(qty, d("10"), d("3"))).toBe("PARTIALLY_RECEIVED");
  });

  it("FULLY_RECEIVED when net received covers effective quantity", () => {
    expect(purchasingStatusOf(qty, d("10"), d("10"))).toBe("FULLY_RECEIVED");
  });

  it("returns to PARTIALLY_RECEIVED after a supplier return dips below full", () => {
    // net received drops from 10 to 8 after returning 2
    expect(purchasingStatusOf(qty, d("10"), d("8"))).toBe("PARTIALLY_RECEIVED");
  });
});

describe("movement summary math", () => {
  it("computes net received / delivered / on-hand", () => {
    const summary = emptySummary();
    summary.received = d("10");
    summary.returnedToSupplier = d("2");
    summary.delivered = d("5");
    summary.customerReturned = d("1");

    expect(netReceived(summary).toString()).toBe("8");
    expect(netDelivered(summary).toString()).toBe("4");
    expect(onHand(summary).toString()).toBe("4");
  });
});

describe("document numbering", () => {
  it("formats sequential numbers with year and padding", () => {
    expect(formatDocumentNumber("PO", 2026, 1)).toBe("PO-2026-0001");
    expect(formatDocumentNumber("GR", 2026, 123)).toBe("GR-2026-0123");
    expect(formatDocumentNumber("SR", 2026, 12345)).toBe("SR-2026-12345");
  });
});
