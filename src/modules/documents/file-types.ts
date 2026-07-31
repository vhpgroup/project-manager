import { ValidationError } from "@/lib/errors";

/**
 * Business-document file-type whitelist.
 *
 * The EXTENSION is the primary gate: the browser-declared MIME type is
 * client-controlled and often generic, so it can never widen access — when
 * present it must merely be consistent with the extension (or a generic
 * binary/empty value). Executables, scripts and HTML are rejected by simply
 * not being on the list — this keeps stored-document download endpoints from
 * ever serving active content.
 *
 * Included types reflect real chứng từ: scan/ảnh chụp (PDF + ảnh), bộ Office,
 * hóa đơn điện tử Việt Nam (XML), bảng kê (CSV/TXT) và file nén.
 */
const ALLOWED_FILE_TYPES: Record<string, readonly string[]> = {
  pdf: ["application/pdf"],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  bmp: ["image/bmp"],
  tif: ["image/tiff"],
  tiff: ["image/tiff"],
  heic: ["image/heic", "image/heif"],
  doc: ["application/msword"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  xls: ["application/vnd.ms-excel"],
  xlsx: [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  odt: ["application/vnd.oasis.opendocument.text"],
  ods: ["application/vnd.oasis.opendocument.spreadsheet"],
  txt: ["text/plain"],
  csv: ["text/csv", "application/csv", "application/vnd.ms-excel"],
  xml: ["application/xml", "text/xml"],
  zip: ["application/zip", "application/x-zip-compressed"],
  rar: ["application/vnd.rar", "application/x-rar-compressed"],
  "7z": ["application/x-7z-compressed"],
};

/** MIME values any extension may carry (browser didn't sniff the type). */
const GENERIC_MIME_TYPES = new Set(["application/octet-stream", ""]);

export const ALLOWED_DOCUMENT_EXTENSIONS = Object.keys(
  ALLOWED_FILE_TYPES,
).sort();

export function fileExtensionOf(fileName: string): string | null {
  const match = /\.([A-Za-z0-9]+)$/.exec(fileName.trim());
  return match ? match[1]!.toLowerCase() : null;
}

/**
 * Throws `ValidationError` unless the file name carries a whitelisted
 * extension AND the declared MIME type (when specific) matches it.
 */
export function assertAllowedDocumentFile(
  fileName: string,
  mimeType: string | null | undefined,
): void {
  const extension = fileExtensionOf(fileName);
  const allowedMimes = extension ? ALLOWED_FILE_TYPES[extension] : undefined;
  if (!extension || !allowedMimes) {
    throw new ValidationError(
      `Loại file không được hỗ trợ. Chấp nhận: ${ALLOWED_DOCUMENT_EXTENSIONS.join(", ")}.`,
    );
  }

  const declared = (mimeType ?? "").trim().toLowerCase();
  if (!GENERIC_MIME_TYPES.has(declared) && !allowedMimes.includes(declared)) {
    throw new ValidationError(
      `Nội dung file ("${declared}") không khớp phần mở rộng .${extension}.`,
    );
  }
}

/**
 * Canonical MIME type to store/serve: the declared one when it is specific
 * and consistent, otherwise the extension's canonical type. Callers must
 * validate with `assertAllowedDocumentFile` first.
 */
export function resolveDocumentMimeType(
  fileName: string,
  mimeType: string | null | undefined,
): string {
  const extension = fileExtensionOf(fileName);
  const allowedMimes = extension ? ALLOWED_FILE_TYPES[extension] : undefined;
  const declared = (mimeType ?? "").trim().toLowerCase();
  if (allowedMimes?.includes(declared)) return declared;
  return allowedMimes?.[0] ?? "application/octet-stream";
}
