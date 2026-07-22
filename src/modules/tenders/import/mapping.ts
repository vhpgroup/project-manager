/**
 * Column mapping between spreadsheet headers and TenderItem fields.
 * `suggestMapping` fuzzy-matches Vietnamese/English header names so most
 * real-world files map automatically; users can adjust before validating.
 */

export const IMPORT_FIELDS = [
  "lot",
  "itemCode",
  "itemName",
  "description",
  "brand",
  "model",
  "origin",
  "manufacturer",
  "specifications",
  "unit",
  "quantity",
  "unitPriceExcludingTax",
  "taxRate",
  "unitPriceIncludingTax",
  "warrantyMonths",
  "deliveryDeadline",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const FIELD_LABELS: Record<ImportField, string> = {
  lot: "Lô",
  itemCode: "Mã hàng hóa",
  itemName: "Tên hàng hóa",
  description: "Mô tả",
  brand: "Thương hiệu",
  model: "Model",
  origin: "Xuất xứ",
  manufacturer: "Nhà sản xuất",
  specifications: "Thông số kỹ thuật",
  unit: "Đơn vị tính",
  quantity: "Số lượng",
  unitPriceExcludingTax: "Đơn giá chưa VAT",
  taxRate: "Thuế suất VAT (%)",
  unitPriceIncludingTax: "Đơn giá có VAT",
  warrantyMonths: "Bảo hành (tháng)",
  deliveryDeadline: "Thời hạn giao",
};

export const REQUIRED_FIELDS: ImportField[] = [
  "itemCode",
  "itemName",
  "unit",
  "quantity",
  "unitPriceExcludingTax",
];

/** field → 0-based column index in the sheet (null = not mapped). */
export type ColumnMapping = Partial<Record<ImportField, number | null>>;

const FIELD_ALIASES: Record<ImportField, string[]> = {
  lot: ["lo", "lot", "lo so", "phan lo", "goi lo"],
  itemCode: ["ma hang", "ma hang hoa", "ma", "item code", "code", "ma hh", "ma vat tu", "stt"],
  itemName: [
    "ten hang",
    "ten hang hoa",
    "ten thiet bi",
    "danh muc hang hoa",
    "ten vat tu",
    "item name",
    "noi dung",
    "mo ta hang hoa",
    "ten san pham",
  ],
  description: ["mo ta", "dien giai", "description", "ghi chu mo ta"],
  brand: ["thuong hieu", "hang", "nhan hieu", "brand", "hang san xuat brand"],
  model: ["model", "ma hieu", "ky hieu", "model may"],
  origin: ["xuat xu", "origin", "nuoc san xuat", "noi san xuat"],
  manufacturer: ["nha san xuat", "hang san xuat", "manufacturer", "nsx"],
  specifications: [
    "thong so",
    "thong so ky thuat",
    "quy cach",
    "cau hinh",
    "specifications",
    "spec",
    "tskt",
  ],
  unit: ["dvt", "don vi", "don vi tinh", "unit"],
  quantity: ["so luong", "sl", "quantity", "qty", "khoi luong"],
  unitPriceExcludingTax: [
    "don gia",
    "don gia chua vat",
    "don gia truoc thue",
    "don gia chua thue",
    "gia chua vat",
    "unit price",
    "don gia (chua vat)",
  ],
  taxRate: ["vat", "thue suat", "thue", "% vat", "thue suat vat", "vat rate", "thue gtgt"],
  unitPriceIncludingTax: [
    "don gia co vat",
    "don gia sau thue",
    "don gia da vat",
    "gia co vat",
    "don gia (co vat)",
    "don gia gom vat",
  ],
  warrantyMonths: ["bao hanh", "bh", "warranty", "bao hanh (thang)", "thoi gian bao hanh"],
  deliveryDeadline: [
    "thoi han giao",
    "han giao",
    "han giao hang",
    "thoi gian giao hang",
    "ngay giao",
    "tien do giao hang",
    "delivery",
    "deadline",
  ],
};

/** Lowercase, strip Vietnamese diacritics and collapse whitespace. */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9%() ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Suggest a mapping for the given headers. Exact alias matches win; then
 * "alias contained in header" (longest alias first) fills the gaps.
 */
export function suggestMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = {};
  const usedColumns = new Set<number>();

  // Pass 1: exact matches. Aliases are listed in priority order per field,
  // so "Mã hàng" wins over the "STT" fallback even when STT appears first.
  for (const field of IMPORT_FIELDS) {
    outer: for (const alias of FIELD_ALIASES[field]) {
      for (let col = 0; col < normalized.length; col += 1) {
        if (usedColumns.has(col)) continue;
        if (normalized[col] === alias) {
          mapping[field] = col;
          usedColumns.add(col);
          break outer;
        }
      }
    }
  }

  // Pass 2: substring matches, longest alias first to avoid "don gia"
  // stealing the "don gia co vat" column.
  const fieldsByAliasLength = [...IMPORT_FIELDS].sort((a, b) => {
    const maxA = Math.max(...FIELD_ALIASES[a].map((alias) => alias.length));
    const maxB = Math.max(...FIELD_ALIASES[b].map((alias) => alias.length));
    return maxB - maxA;
  });

  for (const field of fieldsByAliasLength) {
    if (mapping[field] !== undefined) continue;
    const aliases = [...FIELD_ALIASES[field]].sort(
      (a, b) => b.length - a.length,
    );
    outer: for (const alias of aliases) {
      for (let col = 0; col < normalized.length; col += 1) {
        if (usedColumns.has(col)) continue;
        const header = normalized[col]!;
        if (header === "" || alias.length < 2) continue;
        if (header.includes(alias)) {
          mapping[field] = col;
          usedColumns.add(col);
          break outer;
        }
      }
    }
  }

  return mapping;
}
