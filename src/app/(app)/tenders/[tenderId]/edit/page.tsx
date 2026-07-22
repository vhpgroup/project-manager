import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { getTenderById } from "@/modules/tenders/service";
import { listCustomers } from "@/modules/customers/service";
import { prisma } from "@/lib/db";
import { updateTenderAction } from "@/modules/tenders/actions";
import { Card, PageHeader } from "@/components/ui";
import { TenderForm } from "../../tender-form";

export const metadata: Metadata = { title: "Sửa gói thầu" };
export const dynamic = "force-dynamic";

export default async function EditTenderPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.write");
  const { tenderId } = await params;

  const [tender, customers, users] = await Promise.all([
    getTenderById(ctx, tenderId),
    listCustomers(ctx, { pageSize: 100, includeInactive: true }),
    prisma.user.findMany({
      where: { organizationId: ctx.organizationId, isActive: true },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const action = updateTenderAction.bind(null, tender.id);

  return (
    <div className="max-w-3xl">
      <PageHeader title="Sửa thông tin gói thầu" />
      <Card className="p-6">
        <TenderForm
          action={action}
          initial={{
            code: tender.code,
            name: tender.name,
            description: tender.description,
            customerId: tender.customerId,
            managerId: tender.managerId,
            awardDecisionNumber: tender.awardDecisionNumber,
            awardDate: tender.awardDate
              ? tender.awardDate.toISOString().slice(0, 10)
              : "",
            notes: tender.notes,
          }}
          customers={customers.customers.map((customer) => ({
            id: customer.id,
            label: `${customer.code} — ${customer.name}`,
          }))}
          managers={users.map((user) => ({ id: user.id, label: user.fullName }))}
          submitLabel="Lưu thay đổi"
        />
      </Card>
    </div>
  );
}
