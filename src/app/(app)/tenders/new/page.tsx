import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { listCustomers } from "@/modules/customers/service";
import { prisma } from "@/lib/db";
import { createTenderAction } from "@/modules/tenders/actions";
import { Card, PageHeader } from "@/components/ui";
import { TenderForm } from "../tender-form";

export const metadata: Metadata = { title: "Thêm gói thầu" };
export const dynamic = "force-dynamic";

export default async function NewTenderPage() {
  const ctx = await requirePermission("tender.write");

  const [customers, users] = await Promise.all([
    listCustomers(ctx, { pageSize: 100 }),
    prisma.user.findMany({
      where: { organizationId: ctx.organizationId, isActive: true },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader title="Thêm gói thầu" />
      <Card className="p-6">
        <TenderForm
          action={createTenderAction}
          customers={customers.customers.map((customer) => ({
            id: customer.id,
            label: `${customer.code} — ${customer.name}`,
          }))}
          managers={users.map((user) => ({ id: user.id, label: user.fullName }))}
          submitLabel="Tạo gói thầu"
        />
      </Card>
    </div>
  );
}
