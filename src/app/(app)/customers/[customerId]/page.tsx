import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getCustomerById } from "@/modules/customers/service";
import {
  addCustomerContactAction,
  deleteCustomerContactAction,
  setCustomerActiveAction,
  updateCustomerAction,
} from "@/modules/customers/actions";
import { Card, PageHeader, Td, Th } from "@/components/ui";
import { CustomerForm } from "../customer-form";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Chi tiết khách hàng" };
export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const ctx = await requirePermission("customer.read");
  const { customerId } = await params;
  const customer = await getCustomerById(ctx, customerId);
  const canWrite = hasPermission(ctx, "customer.write");

  const updateAction = updateCustomerAction.bind(null, customer.id);
  const addContactAction = addCustomerContactAction.bind(null, customer.id);
  const toggleActiveAction = setCustomerActiveAction.bind(
    null,
    customer.id,
    !customer.isActive,
  );

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={customer.name}
        subtitle={`Mã: ${customer.code} — ${customer._count.tenders} gói thầu`}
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
                {customer.isActive ? "Ngừng hoạt động" : "Kích hoạt lại"}
              </button>
            </form>
          ) : undefined
        }
      />

      {canWrite ? (
        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Thông tin khách hàng
          </h2>
          <CustomerForm
            action={updateAction}
            initial={customer}
            submitLabel="Lưu thay đổi"
          />
        </Card>
      ) : (
        <Card className="p-6">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt className="text-slate-500">Mã số thuế</dt>
            <dd>{customer.taxCode ?? "—"}</dd>
            <dt className="text-slate-500">Địa chỉ</dt>
            <dd>{customer.address ?? "—"}</dd>
            <dt className="text-slate-500">Điện thoại</dt>
            <dd>{customer.phone ?? "—"}</dd>
            <dt className="text-slate-500">Email</dt>
            <dd>{customer.email ?? "—"}</dd>
          </dl>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">
          Người liên hệ ({customer.contacts.length})
        </h2>
        {customer.contacts.length > 0 ? (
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
              {customer.contacts.map((contact) => (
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
                          await deleteCustomerContactAction(
                            customer.id,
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
