"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Client-side form primitives — Fluent 2 styling. */

export function SubmitButton({
  children,
  variant = "primary",
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger";
}) {
  const { pending } = useFormStatus();
  const base =
    variant === "primary"
      ? "bg-brand text-white hover:bg-brand-hover active:bg-brand-pressed"
      : variant === "danger"
        ? "bg-red-600 text-white hover:bg-red-700"
        : "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100 active:bg-slate-200";
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${base}`}
    >
      {pending ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {pending ? "Đang xử lý…" : children}
    </button>
  );
}

export function Field({
  label,
  htmlFor,
  required,
  error,
  children,
  className = "",
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="block text-[13px] font-semibold text-slate-900"
      >
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </label>
      <div className="mt-1">{children}</div>
      {error ? <p className="mt-1 text-xs text-red-700">{error}</p> : null}
    </div>
  );
}

/**
 * Fluent input: 1px neutral border, 4px radius, and the signature
 * bottom-accent stroke on focus.
 */
export const inputClass =
  "block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-brand focus:outline-none focus:[box-shadow:inset_0_-2px_0_0_#0f6cbd]";

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {message}
    </p>
  );
}

export function FormSuccess({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
      {message}
    </p>
  );
}
