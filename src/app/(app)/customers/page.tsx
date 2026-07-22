import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listCustomers } from "@/modules/customers/service";
import {
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  Td,
  Th,
} from "@/components/ui";

export const metadata: Metadata = { title: "Khách hàng" };
export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; all?: string }>;
}) {
  const ctx = await requirePermission("customer.read");
  const params = await searchParams;
  const result = await listCustomers(ctx, {
    search: params.q,
    includeInactive: params.all === "1",
    page: Number(params.page ?? "1") || 1,
  });
  const canWrite = hasPermission(ctx, "customer.write");
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div>
      <PageHeader
        title="Khách hàng"
        subtitle={`${result.total} khách hàng`}
        actions={
          canWrite ? (
            <LinkButton href="/customers/new">+ Thêm khách hàng</LinkButton>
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
        {result.customers.length === 0 ? (
          <EmptyState
            message="Chưa có khách hàng nào"
            action={
              canWrite ? (
                <LinkButton href="/customers/new">Thêm khách hàng đầu tiên</LinkButton>
              ) : undefined
            }
          />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Mã</Th>
                <Th>Tên khách hàng</Th>
                <Th>MST</Th>
                <Th>Điện thoại</Th>
                <Th>Số gói thầu</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.customers.map((customer) => (
                <tr key={customer.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/customers/${customer.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {customer.code}
                    </Link>
                  </Td>
                  <Td>{customer.name}</Td>
                  <Td>{customer.taxCode ?? "—"}</Td>
                  <Td>{customer.phone ?? "—"}</Td>
                  <Td>{customer._count.tenders}</Td>
                  <Td>
                    {customer.isActive ? (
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
        basePath="/customers"
        searchParams={{ q: params.q, all: params.all }}
      />
    </div>
  );
}
