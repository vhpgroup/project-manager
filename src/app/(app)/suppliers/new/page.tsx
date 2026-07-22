import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { createSupplierAction } from "@/modules/suppliers/actions";
import { Card, PageHeader } from "@/components/ui";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Thêm nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function NewSupplierPage() {
  await requirePermission("supplier.write");

  return (
    <div className="max-w-2xl">
      <PageHeader title="Thêm nhà cung cấp" />
      <Card className="p-6">
        <SupplierForm
          action={createSupplierAction}
          submitLabel="Tạo nhà cung cấp"
        />
      </Card>
    </div>
  );
}
