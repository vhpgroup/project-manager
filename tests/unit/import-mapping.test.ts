import { describe, expect, it } from "vitest";
import {
  normalizeHeader,
  suggestMapping,
} from "@/modules/tenders/import/mapping";

describe("normalizeHeader", () => {
  it("strips diacritics and normalizes whitespace", () => {
    expect(normalizeHeader("Tên hàng hóa")).toBe("ten hang hoa");
    expect(normalizeHeader("  Đơn  vị   tính ")).toBe("don vi tinh");
    expect(normalizeHeader("Đơn giá (chưa VAT)")).toBe("don gia (chua vat)");
  });
});

describe("suggestMapping", () => {
  it("maps a typical Vietnamese tender item sheet", () => {
    const headers = [
      "STT",
      "Tên hàng hóa",
      "Mã hàng",
      "ĐVT",
      "Số lượng",
      "Đơn giá chưa VAT",
      "Thuế suất",
      "Đơn giá có VAT",
      "Xuất xứ",
      "Hãng sản xuất",
      "Model",
      "Bảo hành (tháng)",
      "Thời gian giao hàng",
    ];
    const mapping = suggestMapping(headers);

    expect(mapping.itemName).toBe(1);
    expect(mapping.itemCode).toBe(2);
    expect(mapping.unit).toBe(3);
    expect(mapping.quantity).toBe(4);
    expect(mapping.unitPriceExcludingTax).toBe(5);
    expect(mapping.taxRate).toBe(6);
    expect(mapping.unitPriceIncludingTax).toBe(7);
    expect(mapping.origin).toBe(8);
    expect(mapping.manufacturer).toBe(9);
    expect(mapping.model).toBe(10);
    expect(mapping.warrantyMonths).toBe(11);
    expect(mapping.deliveryDeadline).toBe(12);
  });

  it("does not let 'Đơn giá' steal the including-VAT column", () => {
    const headers = ["Đơn giá có VAT", "Đơn giá"];
    const mapping = suggestMapping(headers);
    expect(mapping.unitPriceIncludingTax).toBe(0);
    expect(mapping.unitPriceExcludingTax).toBe(1);
  });

  it("leaves unknown columns unmapped", () => {
    const mapping = suggestMapping(["Cột lạ", "Ghi chú nội bộ ABC"]);
    expect(mapping.itemName).toBeUndefined();
    expect(mapping.quantity).toBeUndefined();
  });
});
