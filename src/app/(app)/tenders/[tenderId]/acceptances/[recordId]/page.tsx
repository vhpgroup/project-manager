import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getAcceptanceById } from "@/modules/acceptances/service";
import { listTenderItems } from "@/modules/tenders/service";
import {
  addAcceptanceItemAction,
  cancelAcceptanceAction,
  cancelAdjustmentAction,
  confirmAcceptanceAction,
  confirmAdjustmentAction,
  createAdjustmentAction,
  deleteAcceptanceItemAction,
} from "@/modules/acceptances/actions";
import { d, roundMoney, ZERO } from "@/lib/decimal";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { AcceptanceItemForm, AdjustmentForm } from "../acceptance-forms";

export const metadata: Metadata = { title: "Biên bản nghiệm thu" };
export const dynamic = "force-dynamic";

export default async function AcceptanceDetailPage({
  params,
}: {
  params: Promise<{ tenderId: string; recordId: string }>;
}) {
  const ctx = await requirePermission("acceptance.read");
  const { tenderId, recordId } = await params;

  const [record, items] = await Promise.all([
    getAcceptanceById(ctx, recordId),
    listTenderItems(ctx, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "acceptance.write");
  const canConfirm = hasPermission(ctx, "acceptance.confirm");

  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.itemCode} — ${item.itemName}`,
  }));

  const totalValue = record.items.reduce(
    (acc, item) =>
      acc.plus(roundMoney(d(item.quantity).times(d(item.unitPriceExcludingTax)))),
    ZERO,
  );

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Biên bản ${record.acceptanceNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={record.status} />
            <span>
              Ngày: {formatDate(record.acceptanceDate)} — Giá trị chưa VAT:{" "}
              <strong>{formatMoney(totalValue.toString())} đ</strong>
            </span>
          </span>
        }
        actions={
          canConfirm && record.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận nghiệm thu"
              action={confirmAcceptanceAction.bind(null, tenderId, record.id)}
            />
          ) : undefined
        }
      />

      {record.participants ? (
        <Card className="p-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium">Thành phần:</span> {record.participants}
          </p>
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng nghiệm thu ({record.items.length})
        </h2>
        {record.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hàng hóa</Th>
                <Th className="text-right">SL nghiệm thu</Th>
                <Th className="text-right">Đơn giá chưa VAT</Th>
                <Th className="text-right">Thành tiền</Th>
                {canWrite && record.status === "DRAFT" ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {record.items.map((item) => (
                <tr key={item.id}>
                  <Td>
                    <span className="font-medium">{item.tenderItem.itemCode}</span>
                    <span className="block text-xs text-slate-500">
                      {item.tenderItem.itemName}
                    </span>
                  </Td>
                  <Td className="text-right">
                    {formatQty(item.quantity.toString())} {item.tenderItem.unit}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(item.unitPriceExcludingTax.toString())}
                  </Td>
                  <Td className="text-right font-medium">
                    {formatMoney(
                      roundMoney(
                        d(item.quantity).times(d(item.unitPriceExcludingTax)),
                      ).toString(),
                    )}
                  </Td>
                  {canWrite && record.status === "DRAFT" ? (
                    <Td>
                      <form
                        action={async () => {
                          "use server";
                          await deleteAcceptanceItemAction(
                            tenderId,
                            record.id,
                            item.id,
                          );
                        }}
                      >
                        <button className="text-xs text-red-500 hover:underline">
                          Xóa
                        </button>
                      </form>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng nào</p>
        )}

        {canWrite && record.status === "DRAFT" ? (
          <AcceptanceItemForm
            action={addAcceptanceItemAction.bind(null, tenderId, record.id)}
            itemOptions={itemOptions}
          />
        ) : null}
      </Card>

      {record.status === "CONFIRMED" || record.adjustments.length > 0 ? (
        <Card className="p-6">
          <h2 className="mb-1 text-sm font-semibold text-slate-900">
            Điều chỉnh nghiệm thu ({record.adjustments.length})
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Biên bản đã xác nhận không sửa trực tiếp — sai sót xử lý bằng điều
            chỉnh (thường là điều chỉnh giảm).
          </p>
          {record.adjustments.length > 0 ? (
            <div className="mb-4 space-y-2">
              {record.adjustments.map((adjustment) => (
                <div
                  key={adjustment.id}
                  className="rounded-md border border-slate-200 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm">
                      <span className="font-medium">
                        {adjustment.adjustmentNumber}
                      </span>
                      <span className="ml-2">
                        <StatusBadge status={adjustment.status} />
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {adjustment.tenderItem.itemCode} —{" "}
                        {formatQty(adjustment.quantityDelta.toString())} —{" "}
                        {formatDate(adjustment.adjustmentDate)}
                      </span>
                      {adjustment.reason ? (
                        <span className="block text-xs text-slate-400">
                          {adjustment.reason}
                        </span>
                      ) : null}
                    </div>
                    {canConfirm && adjustment.status === "DRAFT" ? (
                      <ConfirmButton
                        label="Xác nhận"
                        action={confirmAdjustmentAction.bind(
                          null,
                          tenderId,
                          record.id,
                          adjustment.id,
                        )}
                      />
                    ) : null}
                  </div>
                  {canConfirm && adjustment.status !== "CANCELLED" ? (
                    <div className="mt-2 border-t border-slate-100 pt-2">
                      <CancelForm
                        label="Hủy điều chỉnh"
                        action={cancelAdjustmentAction.bind(
                          null,
                          tenderId,
                          record.id,
                          adjustment.id,
                        )}
                      />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {canWrite && record.status === "CONFIRMED" ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4">
              <AdjustmentForm
                action={createAdjustmentAction.bind(null, tenderId, record.id)}
                itemOptions={itemOptions}
              />
            </div>
          ) : null}
        </Card>
      ) : null}

      {canConfirm && record.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy biên bản
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Phải hủy các điều chỉnh đã xác nhận trước khi hủy biên bản.
          </p>
          <CancelForm
            label="Hủy biên bản"
            action={cancelAcceptanceAction.bind(null, tenderId, record.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
