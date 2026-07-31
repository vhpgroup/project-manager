import { describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  assertAllowedDocumentFile,
  fileExtensionOf,
  resolveDocumentMimeType,
} from "@/modules/documents/file-types";

describe("document file-type whitelist", () => {
  it("extracts extensions case-insensitively", () => {
    expect(fileExtensionOf("Hop dong.PDF")).toBe("pdf");
    expect(fileExtensionOf("bang-ke.q3.xlsx")).toBe("xlsx");
    expect(fileExtensionOf("khong-duoi")).toBeNull();
    expect(fileExtensionOf("ket-thuc-bang-cham.")).toBeNull();
  });

  it("accepts common business documents", () => {
    const ok: Array<[string, string]> = [
      ["hop-dong.pdf", "application/pdf"],
      ["scan.JPG", "image/jpeg"],
      ["bao-gia.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
      ["bang-ke.xlsx", "application/octet-stream"], // generic MIME is fine
      ["hoadon-dientu.xml", "text/xml"], // hóa đơn điện tử VN
      ["chungtu.zip", "application/zip"],
      ["danh-sach.csv", "application/vnd.ms-excel"], // Windows quirk for CSV
      ["ghi-chu.txt", ""],
    ];
    for (const [name, mime] of ok) {
      expect(() => assertAllowedDocumentFile(name, mime)).not.toThrow();
    }
  });

  it("rejects executables, scripts and web content", () => {
    for (const name of [
      "virus.exe",
      "script.sh",
      "macro.js",
      "trang.html",
      "style.svg",
      "app.msi",
      "khong-duoi",
    ]) {
      expect(() => assertAllowedDocumentFile(name, "")).toThrow(
        ValidationError,
      );
    }
  });

  it("rejects a double extension masking an executable", () => {
    expect(() =>
      assertAllowedDocumentFile("hoa-don.pdf.exe", "application/pdf"),
    ).toThrow(/không được hỗ trợ/);
  });

  it("rejects a specific MIME that contradicts the extension", () => {
    expect(() =>
      assertAllowedDocumentFile("bao-cao.pdf", "text/html"),
    ).toThrow(/không khớp phần mở rộng/);
    expect(() =>
      assertAllowedDocumentFile("anh.png", "application/pdf"),
    ).toThrow(/không khớp phần mở rộng/);
  });

  it("resolves the stored MIME to a canonical value", () => {
    // declared & consistent → kept (normalized to lowercase)
    expect(resolveDocumentMimeType("a.pdf", "Application/PDF")).toBe(
      "application/pdf",
    );
    // generic/empty → canonical type of the extension
    expect(resolveDocumentMimeType("a.xlsx", "application/octet-stream")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(resolveDocumentMimeType("a.jpeg", "")).toBe("image/jpeg");
    // alternative allowed MIME kept as declared
    expect(resolveDocumentMimeType("a.xml", "text/xml")).toBe("text/xml");
  });

  it("publishes the allowed extension list for UI hints", () => {
    expect(ALLOWED_DOCUMENT_EXTENSIONS).toContain("pdf");
    expect(ALLOWED_DOCUMENT_EXTENSIONS).toContain("xml");
    expect(ALLOWED_DOCUMENT_EXTENSIONS).not.toContain("exe");
    expect(ALLOWED_DOCUMENT_EXTENSIONS).not.toContain("html");
  });
});
