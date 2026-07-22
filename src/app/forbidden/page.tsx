import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Không có quyền truy cập" };

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
      <h1 className="text-2xl font-bold text-slate-900">403</h1>
      <p className="text-sm text-slate-600">
        Bạn không có quyền truy cập trang này. Liên hệ quản trị viên nếu bạn
        cho rằng đây là nhầm lẫn.
      </p>
      <Link
        href="/dashboard"
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        Về trang tổng quan
      </Link>
    </main>
  );
}
