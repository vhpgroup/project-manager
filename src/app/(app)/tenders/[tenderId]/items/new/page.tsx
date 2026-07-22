import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { getTenderById } from "@/modules/tenders/service";
import { addItemAction } from "@/modules/tenders/actions";
import { Card, PageHeader } from "@/components/ui";
import { ItemForm } from "../item-form";

export const metadata: Metadata = { title: "Thêm mặt hàng" };
export const dynamic = "force-dynamic";

export default async function NewItemPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.write");
  const { tenderId } = await params;
  const tender = await getTenderById(ctx, tenderId);
  const action = addItemAction.bind(null, tender.id);

  return (
    <div className="max-w-4xl">
      <PageHeader title="Thêm mặt hàng" />
      <Card className="p-6">
        <ItemForm
          action={action}
          lots={tender.lots.map((lot) => ({
            id: lot.id,
            label: `${lot.code} — ${lot.name}`,
          }))}
          submitLabel="Thêm mặt hàng"
        />
      </Card>
    </div>
  );
}
