import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listSupplierInvoices } from "@/modules/invoicing/supplier-service";
import { listSuppliers } from "@/modules/suppliers/service";
import { prisma } from "@/lib/db";
import { createSupplierInvoiceAction } from "@/modules/invoicing/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import { SupplierInvoiceForm } from "./supplier-invoice-form";

export const metadata: Metadata = { title: "Hóa đơn nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function SupplierInvoicesPage() {
  const ctx = await requirePermission("invoice.read");
  const canWrite = hasPermission(ctx, "invoice.write");

  const [invoices, suppliers, orders] = await Promise.all([
    listSupplierInvoices(ctx),
    canWrite ? listSuppliers(ctx, { pageSize: 200 }) : Promise.resolve(null),
    canWrite
      ? prisma.purchaseOrder.findMany({
          where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
          select: {
            id: true,
            orderNumber: true,
            supplierId: true,
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hóa đơn nhà cung cấp"
        subtitle={`${invoices.length} hóa đơn đầu vào`}
      />

      <Card>
        {invoices.length === 0 ? (
          <EmptyState message="Chưa có hóa đơn đầu vào nào" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số hóa đơn</Th>
                <Th>Nhà cung cấp</Th>
                <Th>Ngày</Th>
                <Th>Hạn thanh toán</Th>
                <Th className="text-right">Giá trị có VAT</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/purchasing/invoices/${invoice.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {invoice.invoiceNumber}
                    </Link>
                  </Td>
                  <Td>{invoice.supplier.name}</Td>
                  <Td>{formatDate(invoice.invoiceDate)}</Td>
                  <Td>{formatDate(invoice.dueDate)}</Td>
                  <Td className="text-right">
                    {invoice.status === "CONFIRMED"
                      ? formatMoney(invoice.totalIncludingTax.toString())
                      : "—"}
                  </Td>
                  <Td>
                    <StatusBadge status={invoice.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {canWrite && suppliers ? (
        <Card className="p-6">
          <SupplierInvoiceForm
            action={createSupplierInvoiceAction}
            suppliers={suppliers.suppliers.map((supplier) => ({
              id: supplier.id,
              label: `${supplier.code} — ${supplier.name}`,
            }))}
            orders={orders.map((order) => ({
              id: order.id,
              supplierId: order.supplierId,
              label: order.orderNumber,
            }))}
          />
        </Card>
      ) : null}
    </div>
  );
}
