"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  executeImportAction,
  loadSheetAction,
  stageImportAction,
  validateImportAction,
} from "@/modules/tenders/import/actions";
import type {
  StageResult,
  ValidationSummary,
} from "@/modules/tenders/import/service";
import {
  FIELD_LABELS,
  IMPORT_FIELDS,
  REQUIRED_FIELDS,
  type ColumnMapping,
  type ImportField,
} from "@/modules/tenders/import/mapping";
import { inputClass } from "@/components/form";

type Step = "upload" | "mapping" | "review" | "done";

export function ImportWizard({ tenderId }: { tenderId: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [stage, setStage] = useState<StageResult | null>(null);
  const [sheetName, setSheetName] = useState<string>("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [summary, setSummary] = useState<ValidationSummary | null>(null);
  const [result, setResult] = useState<{
    importedRows: number;
    createdLots: number;
    totalIncludingTax: string;
  } | null>(null);

  function handleUpload(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const response = await stageImportAction(tenderId, formData);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setStage(response.data);
      setSheetName(response.data.defaultSheet ?? "");
      setHeaders(response.data.headers);
      setMapping(response.data.suggestedMapping);
      setStep("mapping");
    });
  }

  function handleSheetChange(nextSheet: string) {
    if (!stage) return;
    setSheetName(nextSheet);
    setError(null);
    startTransition(async () => {
      const response = await loadSheetAction(tenderId, stage.stagingId, nextSheet);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setHeaders(response.headers);
      setMapping(response.suggestedMapping);
    });
  }

  function handleValidate() {
    if (!stage) return;
    setError(null);
    startTransition(async () => {
      const response = await validateImportAction(tenderId, stage.stagingId, {
        sheetName,
        mapping,
      });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setSummary(response.data);
      setStep("review");
    });
  }

  function handleExecute() {
    if (!stage) return;
    setError(null);
    startTransition(async () => {
      const response = await executeImportAction(
        tenderId,
        stage.stagingId,
        { sheetName, mapping },
        stage.fileName,
      );
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.data);
      setStep("done");
      router.refresh();
    });
  }

  const missingRequired = REQUIRED_FIELDS.filter(
    (field) => mapping[field] === undefined || mapping[field] === null,
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-sm font-semibold text-slate-900">
        Nhập danh mục hàng hóa từ Excel
      </h2>
      <ol className="mt-2 flex gap-4 text-xs text-slate-400">
        <li className={step === "upload" ? "font-semibold text-blue-600" : ""}>
          1. Tải file
        </li>
        <li className={step === "mapping" ? "font-semibold text-blue-600" : ""}>
          2. Chọn sheet & ánh xạ cột
        </li>
        <li className={step === "review" ? "font-semibold text-blue-600" : ""}>
          3. Kiểm tra & xác nhận
        </li>
        <li className={step === "done" ? "font-semibold text-emerald-600" : ""}>
          4. Hoàn tất
        </li>
      </ol>

      {error ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {step === "upload" ? (
        <form action={handleUpload} className="mt-4 space-y-3">
          <input
            type="file"
            name="file"
            accept=".xlsx"
            required
            className="block text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100"
          />
          <p className="text-xs text-slate-400">
            Định dạng .xlsx, tối đa 10MB / 5.000 dòng. Cột bắt buộc: mã hàng
            hóa, tên hàng hóa, đơn vị tính, số lượng, đơn giá chưa VAT. Nếu file
            không có mã hàng, có thể ánh xạ cột STT làm mã.
          </p>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {isPending ? "Đang đọc file…" : "Tải lên & tiếp tục"}
          </button>
        </form>
      ) : null}

      {step === "mapping" && stage ? (
        <div className="mt-4 space-y-4">
          {stage.duplicateImportBatchId ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              ⚠️ File này đã được nhập vào gói thầu trước đó — nhập lại sẽ bị
              chặn để tránh trùng dữ liệu.
            </p>
          ) : null}
          <div className="flex items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Sheet
              </label>
              <select
                value={sheetName}
                onChange={(event) => handleSheetChange(event.target.value)}
                className={inputClass}
              >
                {stage.sheets.map((sheet) => (
                  <option key={sheet.name} value={sheet.name}>
                    {sheet.name} ({sheet.rowCount} dòng)
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-400">
              File: {stage.fileName}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_FIELDS.map((field) => (
              <div key={field} className="flex items-center gap-2">
                <label className="w-40 shrink-0 text-xs text-slate-600">
                  {FIELD_LABELS[field]}
                  {REQUIRED_FIELDS.includes(field) ? (
                    <span className="text-red-500"> *</span>
                  ) : null}
                </label>
                <select
                  value={mapping[field] ?? ""}
                  onChange={(event) =>
                    setMapping((prev) => ({
                      ...prev,
                      [field]:
                        event.target.value === ""
                          ? null
                          : Number(event.target.value),
                    }))
                  }
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">— Bỏ qua —</option>
                  {headers.map((header, index) => (
                    <option key={`${index}-${header}`} value={index}>
                      Cột {index + 1}: {header || "(trống)"}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {missingRequired.length > 0 ? (
            <p className="text-xs text-amber-700">
              Chưa ánh xạ: {missingRequired.map((f) => FIELD_LABELS[f as ImportField]).join(", ")}
            </p>
          ) : null}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep("upload")}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ← Chọn file khác
            </button>
            <button
              type="button"
              disabled={isPending || missingRequired.length > 0}
              onClick={handleValidate}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isPending ? "Đang kiểm tra…" : "Kiểm tra dữ liệu →"}
            </button>
          </div>
        </div>
      ) : null}

      {step === "review" && summary ? (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-slate-50 p-3 text-center">
              <p className="text-xs text-slate-500">Tổng dòng</p>
              <p className="text-xl font-bold">{summary.totalRows}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3 text-center">
              <p className="text-xs text-emerald-600">Hợp lệ</p>
              <p className="text-xl font-bold text-emerald-700">
                {summary.validRows}
              </p>
            </div>
            <div className="rounded-lg bg-red-50 p-3 text-center">
              <p className="text-xs text-red-600">Lỗi</p>
              <p className="text-xl font-bold text-red-700">{summary.errorRows}</p>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Tổng giá trị các dòng hợp lệ:{" "}
            <strong>
              {new Intl.NumberFormat("vi-VN").format(
                Number(summary.fileTotals.totalIncludingTax),
              )}{" "}
              đ (có VAT)
            </strong>{" "}
            — đối chiếu với tổng trên file gốc trước khi xác nhận.
          </p>

          {summary.duplicateImportBatchId ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              File này đã được nhập trước đó — hệ thống sẽ chặn khi xác nhận.
            </p>
          ) : null}

          {summary.errorRows > 0 ? (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-red-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-red-50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-700">
                      Dòng
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-700">
                      Lỗi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-red-100">
                  {summary.rows
                    .filter((row) => row.errors.length > 0)
                    .map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="px-3 py-1.5 text-xs">{row.rowNumber}</td>
                        <td className="px-3 py-1.5 text-xs text-red-700">
                          {row.errors.join("; ")}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[800px] text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="px-2 py-1.5 text-left">Dòng</th>
                  <th className="px-2 py-1.5 text-left">Mã</th>
                  <th className="px-2 py-1.5 text-left">Tên hàng hóa</th>
                  <th className="px-2 py-1.5 text-left">ĐVT</th>
                  <th className="px-2 py-1.5 text-right">SL</th>
                  <th className="px-2 py-1.5 text-right">Đơn giá chưa VAT</th>
                  <th className="px-2 py-1.5 text-right">VAT %</th>
                  <th className="px-2 py-1.5 text-left">Lô</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.rows
                  .filter((row) => row.values !== null)
                  .slice(0, 50)
                  .map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-2 py-1">{row.rowNumber}</td>
                      <td className="px-2 py-1 font-medium">
                        {row.values!.itemCode}
                      </td>
                      <td className="max-w-xs truncate px-2 py-1">
                        {row.values!.itemName}
                      </td>
                      <td className="px-2 py-1">{row.values!.unit}</td>
                      <td className="px-2 py-1 text-right">
                        {new Intl.NumberFormat("vi-VN").format(
                          Number(row.values!.quantity),
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">
                        {new Intl.NumberFormat("vi-VN").format(
                          Number(row.values!.unitPriceExcludingTax),
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">
                        {row.values!.taxRate}
                      </td>
                      <td className="px-2 py-1">{row.values!.lot ?? "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep("mapping")}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ← Sửa ánh xạ
            </button>
            <button
              type="button"
              disabled={
                isPending ||
                summary.errorRows > 0 ||
                summary.validRows === 0 ||
                summary.duplicateImportBatchId !== null
              }
              onClick={handleExecute}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isPending
                ? "Đang nhập…"
                : `Xác nhận nhập ${summary.validRows} dòng`}
            </button>
          </div>
          {summary.errorRows > 0 ? (
            <p className="text-xs text-slate-500">
              Sửa các dòng lỗi trong file Excel rồi tải lại, hoặc điều chỉnh ánh
              xạ cột. Hệ thống chỉ nhập khi toàn bộ dòng hợp lệ (nhập nguyên
              khối trong một giao dịch).
            </p>
          ) : null}
        </div>
      ) : null}

      {step === "done" && result ? (
        <div className="mt-4 rounded-lg bg-emerald-50 p-4">
          <p className="font-medium text-emerald-800">
            ✅ Đã nhập {result.importedRows} mặt hàng
            {result.createdLots > 0 ? `, tạo ${result.createdLots} lô mới` : ""}.
          </p>
          <p className="mt-1 text-sm text-emerald-700">
            Tổng giá trị có VAT:{" "}
            {new Intl.NumberFormat("vi-VN").format(
              Number(result.totalIncludingTax),
            )}{" "}
            đ
          </p>
          <div className="mt-3 flex gap-2">
            <a
              href={`/tenders/${tenderId}/items`}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Xem bảng đối soát
            </a>
            <button
              type="button"
              onClick={() => {
                setStage(null);
                setSummary(null);
                setResult(null);
                setStep("upload");
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Nhập file khác
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
