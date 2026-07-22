"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { NavLinks, type NavEntry } from "./nav-links";

/**
 * Mobile hamburger (lives inside the brand suite header) + light slide-in
 * drawer, Fluent style. Desktop sidebar is server-rendered.
 */
export function MobileNav({
  items,
  orgName,
  userName,
  logoutSlot,
}: {
  items: NavEntry[];
  orgName: string;
  userName: string;
  logoutSlot: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở menu"
        className="rounded-md p-1.5 text-white transition hover:bg-white/15 lg:hidden"
      >
        <Icon name="menu" className="h-5 w-5" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-slate-50 shadow-2xl">
            <div className="flex h-12 items-center justify-between bg-brand px-3 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white/20 text-sm font-bold">
                  T
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-tight">
                    Quản lý gói thầu
                  </p>
                  <p className="max-w-44 truncate text-[10px] text-white/80">
                    {orgName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng menu"
                className="rounded-md p-1.5 transition hover:bg-white/15"
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3">
              <NavLinks items={items} onNavigate={() => setOpen(false)} />
            </div>
            <div className="border-t border-slate-200 px-4 py-3">
              <p className="truncate text-sm font-semibold text-slate-900">
                {userName}
              </p>
              <div className="mt-2">{logoutSlot}</div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
