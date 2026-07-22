import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { createCustomerAction } from "@/modules/customers/actions";
import { Card, PageHeader } from "@/components/ui";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Thêm khách hàng" };
export const dynamic = "force-dynamic";

export default async function NewCustomerPage() {
  await requirePermission("customer.write");

  return (
    <div className="max-w-2xl">
      <PageHeader title="Thêm khách hàng" />
      <Card className="p-6">
        <CustomerForm action={createCustomerAction} submitLabel="Tạo khách hàng" />
      </Card>
    </div>
  );
}
