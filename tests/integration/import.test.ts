import ExcelJS from "exceljs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ConflictError, ValidationError } from "@/lib/errors";
import { createCustomer } from "@/modules/customers/service";
import { createTender } from "@/modules/tenders/service";
import { createContract, confirmContract } from "@/modules/contracts/service";
import {
  executeImport,
  stageImportFile,
  validateImport,
} from "@/modules/tenders/import/service";
import { suggestMapping } from "@/modules/tenders/import/mapping";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import type { AuthContext } from "@/modules/permissions/service";

const HEADERS = [
  "Lô",
  "Mã hàng",
  "Tên hàng hóa",
  "ĐVT",
  "Số lượng",
  "Đơn giá chưa VAT",
  "Thuế suất",
  "Đơn giá có VAT",
  "Bảo hành (tháng)",
  "Thời hạn giao",
];

type Row = (string | number | Date | null)[];

async function buildWorkbookBuffer(rows: Row[], headers = HEADERS): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("DanhMuc");
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer as ArrayBuffer);
}

const GOOD_ROWS: Row[] = [
  ["Lô 1", "HH-001", "Máy siêu âm", "Cái", 2, 500000000, "8%", 540000000, 24, "31/12/2026"],
  ["Lô 1", "HH-002", "Máy X-quang", "Cái", 1, 1200000000, 8, null, 36, "31/12/2026"],
  ["Lô 2", "HH-003", "Bàn mổ đa năng", "Chiếc", 3, 250000000, 10, 275000000, 12, null],
];

async function setupTender(): Promise<{ ctx: AuthContext; tenderId: string }> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["PROJECT_MANAGER"],
  });
  const ctx = await buildAuthContext(user.id);
  const customer = await createCustomer(ctx, { code: "KH", name: "KH Import" });
  const tender = await createTender(ctx, {
    code: "GT-IMPORT",
    name: "Gói nhập Excel",
    customerId: customer.id,
  });
  return { ctx, tenderId: tender.id };
}

describe("excel import", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("stages, auto-maps, validates and imports a correct file", async () => {
    const { ctx, tenderId } = await setupTender();
    const buffer = await buildWorkbookBuffer(GOOD_ROWS);

    const stage = await stageImportFile(ctx, tenderId, "danh-muc.xlsx", buffer);
    expect(stage.sheets.map((sheet) => sheet.name)).toContain("DanhMuc");
    expect(stage.duplicateImportBatchId).toBeNull();

    // auto-mapping picks up every needed column
    const mapping = stage.suggestedMapping;
    expect(mapping.itemCode).toBe(1);
    expect(mapping.itemName).toBe(2);
    expect(mapping.quantity).toBe(4);

    const summary = await validateImport(ctx, tenderId, stage.stagingId, {
      sheetName: "DanhMuc",
      mapping,
    });
    expect(summary.totalRows).toBe(3);
    expect(summary.errorRows).toBe(0);
    // totals: 2×500M + 1×1200M + 3×250M = 2,950,000,000 excl VAT
    expect(summary.fileTotals.totalExcludingTax).toBe("2950000000");
    // VAT: 80M + 96M + 75M = 251M
    expect(summary.fileTotals.totalTaxAmount).toBe("251000000");

    const result = await executeImport(
      ctx,
      tenderId,
      stage.stagingId,
      { sheetName: "DanhMuc", mapping },
      "danh-muc.xlsx",
    );
    expect(result.importedRows).toBe(3);
    expect(result.createdLots).toBe(2); // Lô 1, Lô 2

    const items = await prisma.tenderItem.findMany({
      where: { tenderId },
      orderBy: { itemCode: "asc" },
    });
    expect(items).toHaveLength(3);
    // tax-rate parsing: "8%" -> 8
    expect(items[0]!.taxRate.toString()).toBe("8");
    // date parsing dd/mm/yyyy
    expect(items[0]!.deliveryDeadline!.toISOString().slice(0, 10)).toBe(
      "2026-12-31",
    );
    // batch history recorded
    const batches = await prisma.importBatch.findMany({ where: { tenderId } });
    expect(batches).toHaveLength(1);
    expect(batches[0]!.importedRows).toBe(3);
  });

  it("blocks importing the exact same file twice (hash dedup)", async () => {
    const { ctx, tenderId } = await setupTender();
    const buffer = await buildWorkbookBuffer(GOOD_ROWS);

    const first = await stageImportFile(ctx, tenderId, "file.xlsx", buffer);
    const mapping = first.suggestedMapping;
    await executeImport(
      ctx,
      tenderId,
      first.stagingId,
      { sheetName: "DanhMuc", mapping },
      "file.xlsx",
    );

    // staging again flags the duplicate…
    const second = await stageImportFile(ctx, tenderId, "file.xlsx", buffer);
    expect(second.duplicateImportBatchId).not.toBeNull();

    // …and executing is hard-blocked
    await expect(
      executeImport(
        ctx,
        tenderId,
        second.stagingId,
        { sheetName: "DanhMuc", mapping },
        "file.xlsx",
      ),
    ).rejects.toThrow(ConflictError);

    // no duplicated rows were created
    expect(await prisma.tenderItem.count({ where: { tenderId } })).toBe(3);
  });

  it("reports duplicated item codes inside the file as row errors", async () => {
    const { ctx, tenderId } = await setupTender();
    const rows: Row[] = [
      ...GOOD_ROWS,
      ["Lô 1", "HH-001", "Dòng trùng mã", "Cái", 1, 1000, 10, null, null, null],
    ];
    const buffer = await buildWorkbookBuffer(rows);
    const stage = await stageImportFile(ctx, tenderId, "dup-rows.xlsx", buffer);

    const summary = await validateImport(ctx, tenderId, stage.stagingId, {
      sheetName: "DanhMuc",
      mapping: stage.suggestedMapping,
    });
    // both occurrences of HH-001 become errors
    expect(summary.errorRows).toBe(2);
    expect(
      summary.rows.filter((row) =>
        row.errors.some((message) => message.includes("trùng trong file")),
      ),
    ).toHaveLength(2);

    await expect(
      executeImport(
        ctx,
        tenderId,
        stage.stagingId,
        { sheetName: "DanhMuc", mapping: stage.suggestedMapping },
        "dup-rows.xlsx",
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("rejects rows whose item codes already exist in the tender", async () => {
    const { ctx, tenderId } = await setupTender();
    const buffer1 = await buildWorkbookBuffer(GOOD_ROWS);
    const stage1 = await stageImportFile(ctx, tenderId, "lan-1.xlsx", buffer1);
    await executeImport(
      ctx,
      tenderId,
      stage1.stagingId,
      { sheetName: "DanhMuc", mapping: stage1.suggestedMapping },
      "lan-1.xlsx",
    );

    // second file (different bytes) re-lists HH-001
    const buffer2 = await buildWorkbookBuffer([
      ["Lô 3", "HH-001", "Trùng mã đã có", "Cái", 5, 999, 10, null, null, null],
      ["Lô 3", "HH-100", "Hàng mới hợp lệ", "Cái", 5, 999, 10, null, null, null],
    ]);
    const stage2 = await stageImportFile(ctx, tenderId, "lan-2.xlsx", buffer2);
    const summary = await validateImport(ctx, tenderId, stage2.stagingId, {
      sheetName: "DanhMuc",
      mapping: stage2.suggestedMapping,
    });

    expect(summary.errorRows).toBe(1);
    expect(summary.rows[0]!.errors[0]).toMatch(/đã tồn tại trong gói thầu/);
    expect(summary.validRows).toBe(1);
  });

  it("fails fast when required columns are not mapped", async () => {
    const { ctx, tenderId } = await setupTender();
    const buffer = await buildWorkbookBuffer(
      [["A", "B"]],
      ["Cột lạ 1", "Cột lạ 2"],
    );
    const stage = await stageImportFile(ctx, tenderId, "thieu-cot.xlsx", buffer);

    await expect(
      validateImport(ctx, tenderId, stage.stagingId, {
        sheetName: "DanhMuc",
        mapping: suggestMapping(["Cột lạ 1", "Cột lạ 2"]),
      }),
    ).rejects.toThrow(/Thiếu cột bắt buộc/);
  });

  it("reports type errors: bad quantity, bad money, bad tax, inconsistent inclusive price", async () => {
    const { ctx, tenderId } = await setupTender();
    const rows: Row[] = [
      ["Lô 1", "E-01", "SL âm", "Cái", -5, 1000, 10, null, null, null],
      ["Lô 1", "E-02", "SL chữ", "Cái", "nhiều", 1000, 10, null, null, null],
      ["Lô 1", "E-03", "Giá chữ", "Cái", 1, "một nghìn", 10, null, null, null],
      ["Lô 1", "E-04", "Thuế 150", "Cái", 1, 1000, 150, null, null, null],
      ["Lô 1", "E-05", "Giá VAT lệch", "Cái", 1, 1000000, 10, 1200000, null, null],
      ["Lô 1", "E-06", "Dòng chuẩn", "Cái", 1, 1000, 10, null, null, null],
    ];
    const buffer = await buildWorkbookBuffer(rows);
    const stage = await stageImportFile(ctx, tenderId, "loi-kieu.xlsx", buffer);
    const summary = await validateImport(ctx, tenderId, stage.stagingId, {
      sheetName: "DanhMuc",
      mapping: stage.suggestedMapping,
    });

    expect(summary.errorRows).toBe(5);
    expect(summary.validRows).toBe(1);
    const errorTexts = summary.rows.flatMap((row) => row.errors).join(" | ");
    expect(errorTexts).toMatch(/lớn hơn 0/);
    expect(errorTexts).toMatch(/Số lượng không hợp lệ/);
    expect(errorTexts).toMatch(/Đơn giá chưa VAT không hợp lệ/);
    expect(errorTexts).toMatch(/Thuế suất VAT không hợp lệ/);
    expect(errorTexts).toMatch(/không khớp đơn giá chưa VAT/);
  });

  it("blocks imports once a contract is confirmed", async () => {
    const { ctx, tenderId } = await setupTender();
    const buffer1 = await buildWorkbookBuffer(GOOD_ROWS);
    const stage1 = await stageImportFile(ctx, tenderId, "truoc-hd.xlsx", buffer1);
    await executeImport(
      ctx,
      tenderId,
      stage1.stagingId,
      { sheetName: "DanhMuc", mapping: stage1.suggestedMapping },
      "truoc-hd.xlsx",
    );

    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-IMPORT",
    });
    await confirmContract(ctx, contract.id);

    const buffer2 = await buildWorkbookBuffer([
      ["Lô 9", "HH-999", "Hàng thêm sau hợp đồng", "Cái", 1, 1, 0, null, null, null],
    ]);
    await expect(
      stageImportFile(ctx, tenderId, "sau-hd.xlsx", buffer2),
    ).rejects.toThrow(/phụ lục/);
  });
});
