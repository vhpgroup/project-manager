import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  DOCUMENT_CATEGORIES,
  listDocumentsFor,
} from "@/modules/documents/service";
import {
  deleteDocumentAction,
  uploadDocumentAction,
} from "@/modules/documents/actions";
import { formatDateTime } from "@/lib/format";
import { Card, EmptyState, Td, Th } from "@/components/ui";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Chứng từ" };
export const dynamic = "force-dynamic";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function TenderDocumentsPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("document.read");
  const { tenderId } = await params;
  const documents = await listDocumentsFor(ctx, "Tender", tenderId);
  const canWrite = hasPermission(ctx, "document.write");
  const categoryLabels = new Map<string, string>(
    DOCUMENT_CATEGORIES.map((category) => [category.value, category.label]),
  );

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">
          Chứng từ của gói thầu ({documents.length})
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          File tải xuống qua đường dẫn có kiểm tra quyền — không có URL công
          khai cố định; mỗi lượt tải được ghi nhật ký (người tải, thời gian).
        </p>
        {documents.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Tên file</Th>
                <Th>Phân loại</Th>
                <Th className="text-right">Kích thước</Th>
                <Th>Tải lên lúc</Th>
                <Th>Thao tác</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {documents.map((document) => (
                <tr key={document.id} className="hover:bg-slate-50">
                  <Td>
                    <span className="font-medium">{document.fileName}</span>
                    {document.description ? (
                      <span className="block text-xs text-slate-400">
                        {document.description}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-xs">
                    {document.category
                      ? (categoryLabels.get(document.category) ?? document.category)
                      : "—"}
                  </Td>
                  <Td className="text-right text-xs">
                    {formatSize(document.sizeBytes)}
                  </Td>
                  <Td className="text-xs">{formatDateTime(document.createdAt)}</Td>
                  <Td>
                    <div className="flex items-center gap-3">
                      <a
                        href={`/api/documents/${document.id}`}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        ⬇ Tải xuống
                      </a>
                      {canWrite ? (
                        <form
                          action={async () => {
                            "use server";
                            await deleteDocumentAction(
                              document.id,
                              `/tenders/${tenderId}/documents`,
                            );
                          }}
                        >
                          <button className="text-xs text-red-500 hover:underline">
                            Xóa
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState message="Chưa có chứng từ nào" />
        )}

        {canWrite ? (
          <UploadForm
            action={uploadDocumentAction.bind(
              null,
              "Tender",
              tenderId,
              `/tenders/${tenderId}/documents`,
            )}
            categories={[...DOCUMENT_CATEGORIES]}
          />
        ) : null}
      </Card>
    </div>
  );
}
