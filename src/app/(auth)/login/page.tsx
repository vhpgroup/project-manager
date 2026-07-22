import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/modules/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };
export const dynamic = "force-dynamic";

/** Fluent sign-in: light neutral canvas, elevated white card, brand accents. */
export default async function LoginPage() {
  const ctx = await getAuthContext();
  if (ctx) redirect("/dashboard");

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-slate-100 px-4">
      {/* Subtle brand wash at the top, Fluent style */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(15,108,189,.08), transparent)",
        }}
      />

      <div className="relative w-full max-w-md">
        <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-lg sm:p-9">
          <div className="mb-7 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-brand text-lg font-bold text-white">
              T
            </span>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">
                Quản lý gói thầu
              </h1>
              <p className="text-xs text-slate-500">
                Đăng nhập bằng tài khoản nội bộ
              </p>
            </div>
          </div>
          <LoginForm />
        </div>
        <p className="mt-5 text-center text-xs text-slate-500">
          Hệ thống nội bộ — mọi thao tác được ghi nhật ký
        </p>
      </div>
    </main>
  );
}
