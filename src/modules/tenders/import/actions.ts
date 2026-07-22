"use server";

import { revalidatePath } from "next/cache";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { actionError } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  executeImport,
  stageImportFile,
  validateImport,
  type ImportResult,
  type SheetSelection,
  type StageResult,
  type ValidationSummary,
} from "./service";
import { loadWorkbook, readSheet } from "./parser";
import { suggestMapping, type ColumnMapping } from "./mapping";
import { readFile } from "node:fs/promises";
import path from "node:path";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

export type StageActionResult =
  | { ok: true; data: StageResult }
  | { ok: false; error: string };

export async function stageImportAction(
  tenderId: string,
  formData: FormData,
): Promise<StageActionResult> {
  try {
    const ctx = await requireCtx();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new ValidationError("Vui lòng chọn file Excel (.xlsx)");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new ValidationError("File vượt quá giới hạn 10MB");
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      throw new ValidationError("Chỉ hỗ trợ định dạng .xlsx");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await stageImportFile(ctx, tenderId, file.name, buffer);
    return { ok: true, data };
  } catch (error) {
    const state = actionError(error);
    return { ok: false, error: state.error ?? "Lỗi không xác định" };
  }
}

export type LoadSheetResult =
  | {
      ok: true;
      headers: string[];
      suggestedMapping: ColumnMapping;
      previewRows: (string | number | Date | null)[][];
    }
  | { ok: false; error: string };

/** Re-read headers/preview when the user picks a different sheet. */
export async function loadSheetAction(
  _tenderId: string,
  stagingId: string,
  sheetName: string,
): Promise<LoadSheetResult> {
  try {
    const ctx = await requireCtx();
    if (!/^[a-f0-9]{32}$/.test(stagingId)) {
      throw new ValidationError("Mã phiên import không hợp lệ");
    }
    const filePath = path.join(
      process.cwd(),
      process.env.IMPORT_STAGING_DIR ?? "storage/imports",
      ctx.organizationId,
      `${stagingId}.xlsx`,
    );
    const buffer = await readFile(filePath);
    const workbook = await loadWorkbook(buffer);
    const sheetData = readSheet(workbook, sheetName, 1);
    return {
      ok: true,
      headers: sheetData.headers,
      suggestedMapping: suggestMapping(sheetData.headers),
      previewRows: sheetData.rows.slice(0, 10),
    };
  } catch (error) {
    const state = actionError(error);
    return { ok: false, error: state.error ?? "Lỗi không xác định" };
  }
}

export type ValidateActionResult =
  | { ok: true; data: ValidationSummary }
  | { ok: false; error: string };

export async function validateImportAction(
  tenderId: string,
  stagingId: string,
  selection: SheetSelection,
): Promise<ValidateActionResult> {
  try {
    const ctx = await requireCtx();
    const data = await validateImport(ctx, tenderId, stagingId, selection);
    return { ok: true, data };
  } catch (error) {
    const state = actionError(error);
    return { ok: false, error: state.error ?? "Lỗi không xác định" };
  }
}

export type ExecuteActionResult =
  | { ok: true; data: ImportResult }
  | { ok: false; error: string };

export async function executeImportAction(
  tenderId: string,
  stagingId: string,
  selection: SheetSelection,
  fileName: string,
): Promise<ExecuteActionResult> {
  try {
    const ctx = await requireCtx();
    const data = await executeImport(
      ctx,
      tenderId,
      stagingId,
      selection,
      fileName,
    );
    revalidatePath(`/tenders/${tenderId}`);
    revalidatePath(`/tenders/${tenderId}/items`);
    revalidatePath(`/tenders/${tenderId}/import`);
    return { ok: true, data };
  } catch (error) {
    const state = actionError(error);
    return { ok: false, error: state.error ?? "Lỗi không xác định" };
  }
}
