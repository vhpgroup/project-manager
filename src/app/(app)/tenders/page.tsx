import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listTenders } from "@/modules/tenders/service";
import { listCustomers } from "@/modules/customers/service";
import { formatDate } from "@/lib/format";
import {
  Card,
  DownloadLink,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  StatusBadge,
  Td,
  Th,
} from "@/components/ui";

export const metadata: Metadata = { title: "Gói thầu" };
export const dynamic = "force-dynamic";

export default async function TendersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    customerId?: string;
    status?: string;
    page?: string;
    sort?: string;
    dir?: string;
  }>;
}) {
  const ctx = await requirePermission("tender.read");
  const params = await searchParams;
  const canWrite = hasPermission(ctx, "tender.write");

  const [result, customerOptions] = await Promise.all([
    listTenders(ctx, {
      search: params.q,
      customerId: params.customerId,
      status: params.status,
      sort: params.sort as "code" | "name" | "createdAt" | undefined,
      dir: params.dir as "asc" | "desc" | undefined,
      page: Number(params.page ?? "1") || 1,
    }),
    hasPermission(ctx, "customer.read")
      ? listCustomers(ctx, { pageSize: 100 })
      : Promise.resolve(null),
  ]);

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div>
      <PageHeader
        title="Gói thầu"
        subtitle={`${result.total} gói thầu`}
        actions={
          <div className="flex gap-2">
            <DownloadLink href="/api/exports/tenders">Xuất Excel</DownloadLink>
            {canWrite ? (
              <LinkButton href="/tenders/new">+ Thêm gói thầu</LinkButton>
            ) : null}
          </div>
        }
      />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Tìm theo mã, tên gói thầu…"
          className="w-64 rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />
        {customerOptions ? (
          <select
            name="customerId"
            defaultValue={params.customerId ?? ""}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">— Tất cả khách hàng —</option>
            {customerOptions.customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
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
          <option value="ACTIVE">Đang thực hiện</option>
          <option value="COMPLETED">Hoàn thành</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>
        <select
          name="sort"
          defaultValue={params.sort ?? "createdAt"}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="createdAt">Mới nhất</option>
          <option value="code">Theo mã</option>
          <option value="name">Theo tên</option>
        </select>
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Lọc
        </button>
      </form>

      <Card>
        {result.tenders.length === 0 ? (
          <EmptyState
            message="Chưa có gói thầu nào khớp bộ lọc"
            action={
              canWrite ? (
                <LinkButton href="/tenders/new">Thêm gói thầu</LinkButton>
              ) : undefined
            }
          />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Mã gói thầu</Th>
                <Th>Tên</Th>
                <Th>Khách hàng</Th>
                <Th>Phụ trách</Th>
                <Th className="text-right">Mặt hàng</Th>
                <Th className="text-right">Hợp đồng</Th>
                <Th>Ngày tạo</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.tenders.map((tender) => (
                <tr key={tender.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/tenders/${tender.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {tender.code}
                    </Link>
                  </Td>
                  <Td className="max-w-md">
                    <span className="line-clamp-2">{tender.name}</span>
                  </Td>
                  <Td>{tender.customer.name}</Td>
                  <Td>{tender.manager?.fullName ?? "—"}</Td>
                  <Td className="text-right">{tender._count.items}</Td>
                  <Td className="text-right">{tender._count.contracts}</Td>
                  <Td>{formatDate(tender.createdAt)}</Td>
                  <Td>
                    <StatusBadge status={tender.status} />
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
        basePath="/tenders"
        searchParams={{
          q: params.q,
          customerId: params.customerId,
          status: params.status,
          sort: params.sort,
          dir: params.dir,
        }}
      />
    </div>
  );
}
