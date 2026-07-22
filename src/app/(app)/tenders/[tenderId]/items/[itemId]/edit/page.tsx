import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { getTenderById } from "@/modules/tenders/service";
import { updateItemAction } from "@/modules/tenders/actions";
import { Card, PageHeader } from "@/components/ui";
import { ItemForm } from "../../item-form";

export const metadata: Metadata = { title: "Sửa mặt hàng" };
export const dynamic = "force-dynamic";

export default async function EditItemPage({
  params,
}: {
  params: Promise<{ tenderId: string; itemId: string }>;
}) {
  const ctx = await requirePermission("tender.write");
  const { tenderId, itemId } = await params;
  const tender = await getTenderById(ctx, tenderId);

  const item = await prisma.tenderItem.findFirst({
    where: {
      id: itemId,
      tenderId: tender.id,
      organizationId: ctx.organizationId,
    },
  });
  if (!item) notFound();

  const action = updateItemAction.bind(null, tender.id, item.id);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={`Sửa mặt hàng ${item.itemCode}`}
        subtitle="Lưu ý: khi hợp đồng đã xác nhận, thay đổi phải thực hiện qua phụ lục"
      />
      <Card className="p-6">
        <ItemForm
          action={action}
          initial={{
            tenderLotId: item.tenderLotId,
            itemCode: item.itemCode,
            itemName: item.itemName,
            description: item.description,
            contractModel: item.contractModel,
            approvedAlternativeModel: item.approvedAlternativeModel,
            brand: item.brand,
            origin: item.origin,
            manufacturer: item.manufacturer,
            specifications: item.specifications,
            unit: item.unit,
            contractQuantity: item.contractQuantity.toString(),
            unitPriceExcludingTax: item.unitPriceExcludingTax.toString(),
            taxRate: item.taxRate.toString(),
            unitPriceIncludingTax: item.unitPriceIncludingTax.toString(),
            deliveryDeadline: item.deliveryDeadline
              ? item.deliveryDeadline.toISOString().slice(0, 10)
              : "",
            warrantyMonths: item.warrantyMonths?.toString() ?? "",
            serialTrackingRequired: item.serialTrackingRequired,
          }}
          lots={tender.lots.map((lot) => ({
            id: lot.id,
            label: `${lot.code} — ${lot.name}`,
          }))}
          submitLabel="Lưu thay đổi"
        />
      </Card>
    </div>
  );
}
