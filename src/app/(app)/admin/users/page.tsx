import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { listUsers } from "@/modules/users/service";

export const metadata: Metadata = { title: "Người dùng" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const ctx = await requirePermission("user.manage");
  const users = await listUsers(ctx);

  return (
    <div className="max-w-4xl">
      <h1 className="text-xl font-bold text-slate-900">Người dùng</h1>
      <p className="mt-1 text-sm text-slate-500">
        {users.length} tài khoản trong tổ chức
      </p>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Họ tên</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Vai trò</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Ngày tạo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  {user.fullName}
                </td>
                <td className="px-4 py-2.5 text-slate-600">{user.email}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {user.roles.map((role) => (
                      <span
                        key={role.code}
                        className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700"
                      >
                        {role.name}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  {user.isActive ? (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                      Hoạt động
                    </span>
                  ) : (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                      Đã khóa
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500">
                  {new Intl.DateTimeFormat("vi-VN", {
                    dateStyle: "short",
                    timeZone: "Asia/Ho_Chi_Minh",
                  }).format(user.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Tạo tài khoản mới và gán vai trò sẽ có giao diện ở phase hoàn thiện;
        hiện dùng seed script hoặc API nội bộ.
      </p>
    </div>
  );
}
