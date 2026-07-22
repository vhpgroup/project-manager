import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { listSuppliers } from "@/modules/suppliers/service";
import { Card, PageHeader } from "@/components/ui";
import { NewOrderForm } from "./order-form";

export const metadata: Metadata = { title: "Tạo đơn mua" };
export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const ctx = await requirePermission("purchasing.write");
  const suppliers = await listSuppliers(ctx, { pageSize: 200 });

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Tạo đơn mua"
        subtitle="Sau khi tạo, thêm dòng hàng và phân bổ vào dòng thầu trước khi xác nhận"
      />
      <Card className="p-6">
        <NewOrderForm
          suppliers={suppliers.suppliers.map((supplier) => ({
            id: supplier.id,
            label: `${supplier.code} — ${supplier.name}`,
          }))}
        />
      </Card>
    </div>
  );
}
