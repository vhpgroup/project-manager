import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getSupplierById } from "@/modules/suppliers/service";
import {
  addSupplierContactAction,
  deleteSupplierContactAction,
  setSupplierActiveAction,
  updateSupplierAction,
} from "@/modules/suppliers/actions";
import { Card, PageHeader, Td, Th } from "@/components/ui";
import { SupplierForm } from "../supplier-form";
import { ContactForm } from "@/app/(app)/customers/[customerId]/contact-form";

export const metadata: Metadata = { title: "Chi tiết nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ supplierId: string }>;
}) {
  const ctx = await requirePermission("supplier.read");
  const { supplierId } = await params;
  const supplier = await getSupplierById(ctx, supplierId);
  const canWrite = hasPermission(ctx, "supplier.write");

  const updateAction = updateSupplierAction.bind(null, supplier.id);
  const addContactAction = addSupplierContactAction.bind(null, supplier.id);
  const toggleActiveAction = setSupplierActiveAction.bind(
    null,
    supplier.id,
    !supplier.isActive,
  );

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={supplier.name}
        subtitle={`Mã: ${supplier.code} — ${supplier._count.purchaseOrders} đơn mua`}
        actions={
          canWrite ? (
            <form
              action={async () => {
                "use server";
                await toggleActiveAction();
              }}
            >
              <button
                type="submit"
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {supplier.isActive ? "Ngừng hoạt động" : "Kích hoạt lại"}
              </button>
            </form>
          ) : undefined
        }
      />

      {canWrite ? (
        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Thông tin nhà cung cấp
          </h2>
          <SupplierForm
            action={updateAction}
            initial={supplier}
            submitLabel="Lưu thay đổi"
          />
        </Card>
      ) : (
        <Card className="p-6">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt className="text-slate-500">Mã số thuế</dt>
            <dd>{supplier.taxCode ?? "—"}</dd>
            <dt className="text-slate-500">Địa chỉ</dt>
            <dd>{supplier.address ?? "—"}</dd>
            <dt className="text-slate-500">Điện thoại</dt>
            <dd>{supplier.phone ?? "—"}</dd>
            <dt className="text-slate-500">Email</dt>
            <dd>{supplier.email ?? "—"}</dd>
          </dl>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">
          Người liên hệ ({supplier.contacts.length})
        </h2>
        {supplier.contacts.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Họ tên</Th>
                <Th>Chức vụ</Th>
                <Th>Điện thoại</Th>
                <Th>Email</Th>
                {canWrite ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supplier.contacts.map((contact) => (
                <tr key={contact.id}>
                  <Td>{contact.fullName}</Td>
                  <Td>{contact.position ?? "—"}</Td>
                  <Td>{contact.phone ?? "—"}</Td>
                  <Td>{contact.email ?? "—"}</Td>
                  {canWrite ? (
                    <Td>
                      <form
                        action={async () => {
                          "use server";
                          await deleteSupplierContactAction(
                            supplier.id,
                            contact.id,
                          );
                        }}
                      >
                        <button
                          type="submit"
                          className="text-xs text-red-600 hover:underline"
                        >
                          Xóa
                        </button>
                      </form>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có người liên hệ</p>
        )}

        {canWrite ? <ContactForm action={addContactAction} /> : null}
      </Card>
    </div>
  );
}
