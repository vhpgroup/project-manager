import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listOrders } from "@/modules/purchasing/order-service";
import { listSuppliers } from "@/modules/suppliers/service";
import { d, ZERO } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import {
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  StatusBadge,
  Td,
  Th,
} from "@/components/ui";

export const metadata: Metadata = { title: "Đơn mua" };
export const dynamic = "force-dynamic";

export default async function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    supplierId?: string;
    status?: string;
    page?: string;
  }>;
}) {
  const ctx = await requirePermission("purchasing.read");
  const params = await searchParams;
  const canWrite = hasPermission(ctx, "purchasing.write");

  const [result, supplierOptions] = await Promise.all([
    listOrders(ctx, {
      search: params.q,
      supplierId: params.supplierId,
      status: params.status,
      page: Number(params.page ?? "1") || 1,
    }),
    hasPermission(ctx, "supplier.read")
      ? listSuppliers(ctx, { pageSize: 100 })
      : Promise.resolve(null),
  ]);

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div>
      <PageHeader
        title="Đơn mua"
        subtitle={`${result.total} đơn mua`}
        actions={
          canWrite ? (
            <LinkButton href="/purchasing/new">+ Tạo đơn mua</LinkButton>
          ) : undefined
        }
      />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Tìm theo số đơn mua…"
          className="w-56 rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />
        {supplierOptions ? (
          <select
            name="supplierId"
            defaultValue={params.supplierId ?? ""}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">— Tất cả NCC —</option>
            {supplierOptions.suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
        ) : null}
        <select
          name="status"
          defaultValue={params.status ?? ""}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">— Tất cả trạng thái —</option>
          <option value="DRAFT">Nháp</option>
          <option value="CONFIRMED">Đã xác nhận</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Lọc
        </button>
      </form>

      <Card>
        {result.orders.length === 0 ? (
          <EmptyState
            message="Chưa có đơn mua nào"
            action={
              canWrite ? (
                <LinkButton href="/purchasing/new">Tạo đơn mua</LinkButton>
              ) : undefined
            }
          />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số đơn mua</Th>
                <Th>Nhà cung cấp</Th>
                <Th>Ngày đặt</Th>
                <Th className="text-right">Giá trị chưa VAT</Th>
                <Th className="text-right">Phiếu nhận</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.orders.map((order) => {
                const totalExcl = order.items.reduce(
                  (acc, item) =>
                    acc.plus(d(item.quantity).times(d(item.unitPriceExcludingTax))),
                  ZERO,
                );
                return (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <Td>
                      <Link
                        href={`/purchasing/${order.id}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                    </Td>
                    <Td>{order.supplier.name}</Td>
                    <Td>{formatDate(order.orderDate)}</Td>
                    <Td className="text-right">
                      {formatMoney(totalExcl.toString())}
                    </Td>
                    <Td className="text-right">{order._count.receipts}</Td>
                    <Td>
                      <StatusBadge status={order.status} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Pagination
        page={result.page}
        totalPages={totalPages}
        basePath="/purchasing"
        searchParams={{
          q: params.q,
          supplierId: params.supplierId,
          status: params.status,
        }}
      />
    </div>
  );
}
