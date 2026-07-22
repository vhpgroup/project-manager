import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listSuppliers } from "@/modules/suppliers/service";
import {
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  Td,
  Th,
} from "@/components/ui";

export const metadata: Metadata = { title: "Nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; all?: string }>;
}) {
  const ctx = await requirePermission("supplier.read");
  const params = await searchParams;
  const result = await listSuppliers(ctx, {
    search: params.q,
    includeInactive: params.all === "1",
    page: Number(params.page ?? "1") || 1,
  });
  const canWrite = hasPermission(ctx, "supplier.write");
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div>
      <PageHeader
        title="Nhà cung cấp"
        subtitle={`${result.total} nhà cung cấp`}
        actions={
          canWrite ? (
            <LinkButton href="/suppliers/new">+ Thêm nhà cung cấp</LinkButton>
          ) : undefined
        }
      />

      <form method="get" className="mb-4 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Tìm theo tên, mã, MST…"
          className="w-72 rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Tìm kiếm
        </button>
      </form>

      <Card>
        {result.suppliers.length === 0 ? (
          <EmptyState
            message="Chưa có nhà cung cấp nào"
            action={
              canWrite ? (
                <LinkButton href="/suppliers/new">Thêm nhà cung cấp đầu tiên</LinkButton>
              ) : undefined
            }
          />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Mã</Th>
                <Th>Tên nhà cung cấp</Th>
                <Th>MST</Th>
                <Th>Điện thoại</Th>
                <Th className="text-right">Đơn mua</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.suppliers.map((supplier) => (
                <tr key={supplier.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/suppliers/${supplier.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {supplier.code}
                    </Link>
                  </Td>
                  <Td>{supplier.name}</Td>
                  <Td>{supplier.taxCode ?? "—"}</Td>
                  <Td>{supplier.phone ?? "—"}</Td>
                  <Td className="text-right">{supplier._count.purchaseOrders}</Td>
                  <Td>
                    {supplier.isActive ? (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        Hoạt động
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                        Ngừng
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Pagination
        page={result.page}
        totalPages={totalPages}
        basePath="/suppliers"
        searchParams={{ q: params.q, all: params.all }}
      />
    </div>
  );
}
