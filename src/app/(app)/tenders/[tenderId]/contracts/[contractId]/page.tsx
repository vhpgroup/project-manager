import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getContractById } from "@/modules/contracts/service";
import { listTenderItems } from "@/modules/tenders/service";
import {
  addAmendmentItemAction,
  cancelAmendmentAction,
  cancelContractAction,
  confirmAmendmentAction,
  confirmContractAction,
  createAmendmentAction,
  updateContractAction,
} from "@/modules/contracts/actions";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { ContractForm } from "../contract-form";
import {
  AmendmentForm,
  AmendmentItemForm,
  CancelForm,
  ConfirmButton,
} from "./contract-actions";

export const metadata: Metadata = { title: "Chi tiết hợp đồng" };
export const dynamic = "force-dynamic";

const CHANGE_TYPE_LABELS: Record<string, string> = {
  QUANTITY: "Số lượng",
  UNIT_PRICE: "Đơn giá",
  MODEL: "Model",
  DEADLINE: "Thời hạn giao",
  PAYMENT_TERMS: "Điều kiện thanh toán",
  OTHER: "Khác",
};

export default async function ContractDetailPage({
  params,
}: {
  params: Promise<{ tenderId: string; contractId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId, contractId } = await params;

  const [contract, items] = await Promise.all([
    getContractById(ctx, contractId),
    listTenderItems(ctx, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "tender.write");
  const canConfirm = hasPermission(ctx, "tender.confirm");

  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.itemCode} — ${item.itemName}`,
  }));

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Hợp đồng ${contract.contractNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={contract.status} />
            <span>
              Giá trị có VAT:{" "}
              <strong>
                {formatMoney(contract.contractValueIncludingTax.toString())} đ
              </strong>
            </span>
          </span>
        }
        actions={
          canConfirm && contract.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận hợp đồng"
              action={confirmContractAction.bind(null, tenderId, contract.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-slate-500">Giá trị chưa VAT</dt>
            <dd className="font-medium">
              {formatMoney(contract.contractValueExcludingTax.toString())} đ
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Tiền VAT</dt>
            <dd className="font-medium">
              {formatMoney(contract.contractTaxAmount.toString())} đ
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Ngày ký</dt>
            <dd>{formatDate(contract.signedDate)}</dd>
          </div>
          {contract.status === "CONFIRMED" ? (
            <div>
              <dt className="text-xs text-slate-500">Xác nhận lúc</dt>
              <dd>{formatDate(contract.confirmedAt)}</dd>
            </div>
          ) : null}
          {contract.status === "CANCELLED" ? (
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">Lý do hủy</dt>
              <dd className="text-red-600">{contract.cancellationReason}</dd>
            </div>
          ) : null}
        </dl>
        {contract.paymentTerms ? (
          <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
            <span className="font-medium">Thanh toán:</span> {contract.paymentTerms}
          </p>
        ) : null}
      </Card>

      {canWrite && contract.status === "DRAFT" ? (
        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Sửa hợp đồng (bản nháp)
          </h2>
          <ContractForm
            action={updateContractAction.bind(null, tenderId, contract.id)}
            initial={{
              contractNumber: contract.contractNumber,
              name: contract.name,
              signedDate: contract.signedDate?.toISOString().slice(0, 10) ?? "",
              effectiveDate:
                contract.effectiveDate?.toISOString().slice(0, 10) ?? "",
              expiryDate: contract.expiryDate?.toISOString().slice(0, 10) ?? "",
              paymentTerms: contract.paymentTerms,
              deliveryTerms: contract.deliveryTerms,
              warrantyTerms: contract.warrantyTerms,
              notes: contract.notes,
            }}
            submitLabel="Lưu thay đổi"
          />
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">
          Phụ lục hợp đồng ({contract.amendments.length})
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Phụ lục lưu giá trị trước và sau thay đổi — số liệu hợp đồng gốc
          không bị ghi đè. Chỉ phụ lục đã xác nhận mới có hiệu lực.
        </p>

        {contract.amendments.length > 0 ? (
          <div className="space-y-4">
            {contract.amendments.map((amendment) => (
              <div
                key={amendment.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-900">
                      Phụ lục {amendment.amendmentNumber}
                    </span>
                    <span className="ml-2">
                      <StatusBadge status={amendment.status} />
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      Hiệu lực: {formatDate(amendment.effectiveDate)}
                    </span>
                  </div>
                  {canConfirm && amendment.status === "DRAFT" ? (
                    <div className="flex gap-2">
                      <ConfirmButton
                        label="Xác nhận phụ lục"
                        action={confirmAmendmentAction.bind(
                          null,
                          tenderId,
                          contract.id,
                          amendment.id,
                        )}
                      />
                    </div>
                  ) : null}
                </div>

                {amendment.description ? (
                  <p className="mt-1 text-sm text-slate-600">
                    {amendment.description}
                  </p>
                ) : null}

                {amendment.items.length > 0 ? (
                  <table className="mt-3 w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                        <th className="py-1.5 pr-3">Loại</th>
                        <th className="py-1.5 pr-3">Hàng hóa</th>
                        <th className="py-1.5 pr-3">Trước</th>
                        <th className="py-1.5 pr-3">Sau</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {amendment.items.map((item) => {
                        const before =
                          item.beforeQuantity !== null
                            ? formatQty(item.beforeQuantity.toString())
                            : item.beforeUnitPriceExcludingTax !== null
                              ? formatMoney(
                                  item.beforeUnitPriceExcludingTax.toString(),
                                )
                              : item.beforeModel ??
                                (item.beforeDeliveryDeadline
                                  ? formatDate(item.beforeDeliveryDeadline)
                                  : (item.beforeText ?? "—"));
                        const after =
                          item.afterQuantity !== null
                            ? formatQty(item.afterQuantity.toString())
                            : item.afterUnitPriceExcludingTax !== null
                              ? formatMoney(
                                  item.afterUnitPriceExcludingTax.toString(),
                                )
                              : item.afterModel ??
                                (item.afterDeliveryDeadline
                                  ? formatDate(item.afterDeliveryDeadline)
                                  : (item.afterText ?? "—"));
                        return (
                          <tr key={item.id}>
                            <td className="py-1.5 pr-3">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                                {CHANGE_TYPE_LABELS[item.changeType] ??
                                  item.changeType}
                              </span>
                            </td>
                            <td className="py-1.5 pr-3 text-xs">
                              {item.tenderItem
                                ? `${item.tenderItem.itemCode} — ${item.tenderItem.itemName}`
                                : "Cấp hợp đồng"}
                            </td>
                            <td className="py-1.5 pr-3 text-slate-500">{before}</td>
                            <td className="py-1.5 pr-3 font-medium">{after}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    Chưa có nội dung điều chỉnh
                  </p>
                )}

                {canWrite && amendment.status === "DRAFT" ? (
                  <div className="mt-3 border-t border-dashed border-slate-200 pt-3">
                    <AmendmentItemForm
                      action={addAmendmentItemAction.bind(
                        null,
                        tenderId,
                        contract.id,
                        amendment.id,
                      )}
                      items={itemOptions}
                    />
                  </div>
                ) : null}

                {canConfirm && amendment.status !== "CANCELLED" ? (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <CancelForm
                      label="Hủy phụ lục"
                      action={cancelAmendmentAction.bind(
                        null,
                        tenderId,
                        contract.id,
                        amendment.id,
                      )}
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-400">Chưa có phụ lục</p>
        )}

        {canWrite && contract.status === "CONFIRMED" ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-4">
            <AmendmentForm
              action={createAmendmentAction.bind(null, tenderId, contract.id)}
            />
          </div>
        ) : null}
      </Card>

      {canConfirm && contract.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">Hủy hợp đồng</h2>
          <p className="mb-3 text-xs text-slate-500">
            Hợp đồng bị hủy vẫn được lưu để truy vết. Phải hủy các phụ lục đã
            xác nhận trước.
          </p>
          <CancelForm
            label="Hủy hợp đồng"
            action={cancelContractAction.bind(null, tenderId, contract.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
