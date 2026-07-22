import ExcelJS from "exceljs";

/**
 * Excel workbook reading built on exceljs. Normalizes the messy cell value
 * union (formula results, rich text, hyperlinks) into plain
 * string | number | Date | null values.
 */

export type NormalizedCell = string | number | Date | null;

export interface SheetInfo {
  name: string;
  rowCount: number;
}

export interface SheetData {
  headers: string[];
  /** Data rows (after the header row); sparse cells become null. */
  rows: NormalizedCell[][];
  /** 1-based Excel row number of each data row (for error reporting). */
  rowNumbers: number[];
}

export function normalizeCellValue(value: ExcelJS.CellValue): NormalizedCell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === "number" || typeof value === "string") {
    return typeof value === "string" ? value.trim() : value;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") {
    if ("result" in value && value.result !== undefined) {
      // formula cell — use its computed result
      return normalizeCellValue(value.result as ExcelJS.CellValue);
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("error" in value) return null;
  }
  return null;
}

export async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook;
}

export function listSheets(workbook: ExcelJS.Workbook): SheetInfo[] {
  return workbook.worksheets.map((sheet) => ({
    name: sheet.name,
    rowCount: sheet.rowCount,
  }));
}

/**
 * Read one sheet: `headerRow` (1-based) contains the column headers; all
 * following non-empty rows are data.
 */
export function readSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  headerRow = 1,
): SheetData {
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) {
    throw new Error(`Sheet "${sheetName}" không tồn tại trong file`);
  }

  const headerCells = sheet.getRow(headerRow);
  const headers: string[] = [];
  const columnCount = sheet.columnCount;
  for (let col = 1; col <= columnCount; col += 1) {
    const value = normalizeCellValue(headerCells.getCell(col).value);
    headers.push(
      value === null ? "" : typeof value === "string" ? value : String(value),
    );
  }
  // trim trailing empty header columns
  while (headers.length > 0 && headers[headers.length - 1] === "") {
    headers.pop();
  }

  const rows: NormalizedCell[][] = [];
  const rowNumbers: number[] = [];
  for (let rowIdx = headerRow + 1; rowIdx <= sheet.rowCount; rowIdx += 1) {
    const row = sheet.getRow(rowIdx);
    const cells: NormalizedCell[] = [];
    let hasContent = false;
    for (let col = 1; col <= headers.length; col += 1) {
      const value = normalizeCellValue(row.getCell(col).value);
      cells.push(value);
      if (value !== null && value !== "") hasContent = true;
    }
    if (hasContent) {
      rows.push(cells);
      rowNumbers.push(rowIdx);
    }
  }

  return { headers, rows, rowNumbers };
}
