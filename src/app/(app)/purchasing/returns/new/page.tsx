import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { listSuppliers } from "@/modules/suppliers/service";
import { prisma } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";
import { NewReturnForm } from "./return-form";

export const metadata: Metadata = { title: "Tạo phiếu trả hàng" };
export const dynamic = "force-dynamic";

export default async function NewReturnPage() {
  const ctx = await requirePermission("inventory.write");

  const [suppliers, orders] = await Promise.all([
    listSuppliers(ctx, { pageSize: 200 }),
    prisma.purchaseOrder.findMany({
      where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
      select: {
        id: true,
        orderNumber: true,
        supplierId: true,
        supplier: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Tạo phiếu trả hàng nhà cung cấp"
        subtitle="Sau khi tạo, thêm dòng trả và xác nhận để đảo số lượng đã nhận"
      />
      <Card className="p-6">
        <NewReturnForm
          suppliers={suppliers.suppliers.map((supplier) => ({
            id: supplier.id,
            label: `${supplier.code} — ${supplier.name}`,
          }))}
          orders={orders.map((order) => ({
            id: order.id,
            supplierId: order.supplierId,
            label: `${order.orderNumber} (${order.supplier.name})`,
          }))}
        />
      </Card>
    </div>
  );
}
