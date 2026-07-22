/**
 * Generate the sample import file: samples/danh-muc-hang-hoa-mau.xlsx
 * Run: pnpm exec tsx scripts/generate-sample-excel.ts
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";

async function main() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Danh mục hàng hóa");

  sheet.addRow([
    "Lô",
    "Mã hàng",
    "Tên hàng hóa",
    "Mô tả",
    "Thương hiệu",
    "Model",
    "Xuất xứ",
    "Nhà sản xuất",
    "Thông số kỹ thuật",
    "ĐVT",
    "Số lượng",
    "Đơn giá chưa VAT",
    "Thuế suất",
    "Đơn giá có VAT",
    "Bảo hành (tháng)",
    "Thời hạn giao",
  ]);

  const rows: (string | number | null)[][] = [
    ["Lô 1", "HH-001", "Máy siêu âm màu 4D", "Máy siêu âm chẩn đoán", "GE", "Voluson S8", "Hàn Quốc", "GE Healthcare", "4 đầu dò, màn hình 21.5 inch", "Cái", 2, 1250000000, 8, 1350000000, 24, "31/12/2026"],
    ["Lô 1", "HH-002", "Máy X-quang kỹ thuật số", "Chụp X-quang DR", "Siemens", "Multix Impact", "Đức", "Siemens Healthineers", "Detector 43x43cm", "Cái", 1, 2100000000, 8, 2268000000, 24, "31/12/2026"],
    ["Lô 1", "HH-003", "Monitor theo dõi bệnh nhân 5 thông số", null, "Philips", "MX450", "Hà Lan", "Philips", "ECG, SpO2, NIBP, Temp, Resp", "Cái", 10, 185000000, 8, 199800000, 12, "30/11/2026"],
    ["Lô 2", "HH-004", "Bàn mổ đa năng điện thủy lực", null, "Mindray", "HyBase 6100", "Trung Quốc", "Mindray", "Tải trọng 350kg", "Chiếc", 3, 450000000, 10, 495000000, 18, "31/01/2027"],
    ["Lô 2", "HH-005", "Đèn mổ treo trần LED hai nhánh", null, "Dr.Mach", "LED 5+3", "Đức", "Dr.Mach GmbH", "160.000 lux", "Bộ", 3, 380000000, 10, 418000000, 18, "31/01/2027"],
  ];
  for (const row of rows) sheet.addRow(row);

  // Make the header row bold for readability
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 18;
  });

  const dir = path.join(process.cwd(), "samples");
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, "danh-muc-hang-hoa-mau.xlsx");
  await workbook.xlsx.writeFile(filePath);
  console.log(`Sample written to ${filePath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
