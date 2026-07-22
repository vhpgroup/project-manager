/**
 * Build a self-contained, navigable STATIC demo of the app:
 * - Logs in with puppeteer, crawls the fully-rendered pages (real demo data)
 * - Strips scripts, inlines the Tailwind CSS once
 * - Packs every page into <template> blocks with a client-side router that
 *   intercepts in-app links; write actions are disabled with a toast.
 *
 * Output: demo-static/index.html
 * Run:    pnpm exec tsx scripts/build-static-demo.ts
 */
import { mkdir, writeFile } from "node:fs/promises";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Page } from "puppeteer-core";
import { prisma } from "../src/lib/db";

const BASE = process.env.DEMO_BASE_URL ?? "http://127.0.0.1:3300";

interface DemoPage {
  path: string;
  label: string;
  group: string;
}

async function collectPages(): Promise<DemoPage[]> {
  const tender = await prisma.tender.findFirstOrThrow({
    where: { code: "GT-2026-001" },
  });
  const tender2 = await prisma.tender.findFirstOrThrow({
    where: { code: "GT-2026-002" },
  });
  const monitorItem = await prisma.tenderItem.findFirstOrThrow({
    where: { tenderId: tender.id, itemCode: "HH-003" },
  });
  const po = await prisma.purchaseOrder.findFirstOrThrow({
    where: { organizationId: tender.organizationId },
    orderBy: { orderDate: "asc" },
  });
  const receipt = await prisma.goodsReceipt.findFirstOrThrow({
    where: { purchaseOrderId: po.id },
    orderBy: { receiptDate: "asc" },
  });
  const contract = await prisma.contract.findFirstOrThrow({
    where: { tenderId: tender.id },
  });
  const salesInvoice = await prisma.salesInvoice.findFirstOrThrow({
    where: { tenderId: tender.id },
  });
  const supplierInvoice = await prisma.supplierInvoice.findFirstOrThrow({
    where: { organizationId: tender.organizationId },
    orderBy: { invoiceDate: "asc" },
  });
  const cashReceipt = await prisma.receipt.findFirstOrThrow({
    where: { organizationId: tender.organizationId },
  });
  const advance = await prisma.advance.findFirstOrThrow({
    where: { organizationId: tender.organizationId, tenderId: tender.id },
  });
  const t = tender.id;
  const t2 = tender2.id;

  return [
    { path: "/dashboard", label: "Dashboard tài chính ⭐", group: "Chung" },
    { path: "/alerts", label: "Cảnh báo (10 loại) ⭐", group: "Chung" },
    { path: "/tenders", label: "Danh sách gói thầu (2 gói)", group: "Gói thầu 1" },
    { path: `/tenders/${t}`, label: "GT-2026-001 — Tổng quan", group: "Gói thầu 1" },
    { path: `/tenders/${t}/items`, label: "Bảng đối soát ⭐", group: "Gói thầu 1" },
    {
      path: `/tenders/${t}/items/${monitorItem.id}/transactions`,
      label: "Drill-down giao dịch nguồn ⭐",
      group: "Gói thầu 1",
    },
    { path: `/tenders/${t}/purchasing`, label: "Mua hàng của gói", group: "Gói thầu 1" },
    { path: `/tenders/${t}/deliveries`, label: "Giao hàng", group: "Gói thầu 1" },
    { path: `/tenders/${t}/acceptances`, label: "Nghiệm thu", group: "Gói thầu 1" },
    { path: `/tenders/${t}/invoicing`, label: "Hóa đơn & thanh toán", group: "Gói thầu 1" },
    { path: `/tenders/${t}/costs`, label: "Chi phí trực tiếp ⭐", group: "Gói thầu 1" },
    { path: `/tenders/${t}/contracts`, label: "Hợp đồng", group: "Gói thầu 1" },
    {
      path: `/tenders/${t}/contracts/${contract.id}`,
      label: "HĐ-2026/015 + phụ lục",
      group: "Gói thầu 1",
    },
    { path: `/tenders/${t}/documents`, label: "Chứng từ đính kèm ⭐", group: "Gói thầu 1" },
    {
      path: `/tenders/${t2}`,
      label: "GT-2026-002 — Tổng quan (đầu vòng đời)",
      group: "Gói thầu 2",
    },
    { path: `/tenders/${t2}/items`, label: "GT-2026-002 — Đối soát", group: "Gói thầu 2" },
    { path: "/purchasing", label: "Đơn mua (3 PO)", group: "Mua hàng" },
    { path: `/purchasing/${po.id}`, label: "Chi tiết PO (GE)", group: "Mua hàng" },
    {
      path: `/purchasing/${po.id}/receipts/${receipt.id}`,
      label: "Phiếu nhận hàng (serial)",
      group: "Mua hàng",
    },
    { path: "/purchasing/returns", label: "Trả hàng NCC", group: "Mua hàng" },
    { path: "/purchasing/invoices", label: "Hóa đơn NCC", group: "Mua hàng" },
    {
      path: `/purchasing/invoices/${supplierInvoice.id}`,
      label: "Chi tiết HĐ NCC (quá hạn)",
      group: "Mua hàng",
    },
    { path: "/finance", label: "Công nợ & tuổi nợ", group: "Tài chính" },
    { path: `/invoices/${salesInvoice.id}`, label: "Hóa đơn SI-2026-0001", group: "Tài chính" },
    { path: "/finance/receipts", label: "Phiếu thu", group: "Tài chính" },
    {
      path: `/finance/receipts/${cashReceipt.id}`,
      label: "Chi tiết phiếu thu 4 tỷ",
      group: "Tài chính",
    },
    { path: "/finance/payments", label: "Phiếu chi", group: "Tài chính" },
    { path: "/finance/advances", label: "Tạm ứng (2 khoản)", group: "Tài chính" },
    {
      path: `/finance/advances/${advance.id}`,
      label: "Chi tiết tạm ứng 2,9 tỷ",
      group: "Tài chính",
    },
    { path: "/customers", label: "Khách hàng", group: "Danh mục" },
    { path: "/suppliers", label: "Nhà cung cấp", group: "Danh mục" },
    { path: "/admin/users", label: "Người dùng", group: "Hệ thống" },
    { path: "/audit", label: "Nhật ký hệ thống", group: "Hệ thống" },
  ];
}

async function grabBodyHtml(page: Page, path: string): Promise<string> {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 300));
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll("script, next-route-announcer, [id^='__next']")
      .forEach((node) => node.remove());
    return clone.innerHTML;
  });
}

async function grabCss(page: Page): Promise<string> {
  const hrefs = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]"),
    ).map((link) => link.href),
  );
  let css = "";
  for (const href of hrefs) {
    const response = await fetch(href);
    css += `\n/* ${href} */\n${await response.text()}`;
  }
  return css;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function main() {
  const pages = await collectPages();

  const browser = await puppeteer.launch({
    args: [...chromium.args, "--lang=vi-VN"],
    executablePath: await chromium.executablePath(),
    headless: true,
    defaultViewport: { width: 1500, height: 900 },
  });
  const page = await browser.newPage();

  // login
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("#email", "admin@demo.local");
  await page.type("#password", "Demo@2026");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0", timeout: 60000 }),
    page.click("button[type=submit]"),
  ]);
  console.log("✓ logged in");

  const css = await grabCss(page);
  console.log(`✓ css inlined (${Math.round(css.length / 1024)} KB)`);

  const templates: string[] = [];
  const routeEntries: string[] = [];
  for (let index = 0; index < pages.length; index += 1) {
    const demoPage = pages[index]!;
    const html = await grabBodyHtml(page, demoPage.path);
    templates.push(`<template id="pg-${index}">${html}</template>`);
    routeEntries.push(
      `${JSON.stringify(demoPage.path)}: { tpl: "pg-${index}", label: ${JSON.stringify(demoPage.label)} }`,
    );
    console.log(`✓ ${demoPage.path} (${Math.round(html.length / 1024)} KB)`);
  }
  await browser.close();

  const navGroups = new Map<string, DemoPage[]>();
  for (const demoPage of pages) {
    const list = navGroups.get(demoPage.group) ?? [];
    list.push(demoPage);
    navGroups.set(demoPage.group, list);
  }
  const navHtml = [...navGroups.entries()]
    .map(
      ([group, items]) =>
        `<div class="dg"><p>${escapeHtml(group)}</p>${items
          .map(
            (item) =>
              `<a href="#" data-demo-path="${escapeHtml(item.path)}">${escapeHtml(item.label)}</a>`,
          )
          .join("")}</div>`,
    )
    .join("");

  const shell = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Demo — Phần mềm quản lý gói thầu đã trúng</title>
<style>${css}</style>
<style>
  /*
   * Demo chrome — sits ABOVE the app shell.
   * --demo-bar-h is the exact rendered height of #demo-bar; set in JS after
   * first paint so #page-host can use it for its own height calculation.
   */
  :root { --demo-bar-h: 41px; }

  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }

  #demo-bar{
    position: fixed; top: 0; left: 0; right: 0;
    z-index: 9000;                   /* always above everything */
    background: #0f172a; color: #e2e8f0;
    font: 12px/1 -apple-system, Segoe UI, Roboto, sans-serif;
    display: flex; align-items: center; gap: 12px; padding: 0 16px;
    height: var(--demo-bar-h);
    white-space: nowrap;
  }
  #demo-bar strong{color:#fff}
  #demo-bar .badge{background:#1d4ed8;border-radius:4px;padding:2px 8px;font-weight:600}
  #demo-menu-btn{background:#334155;border:none;color:#fff;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px;flex-shrink:0}
  #demo-current{color:#93c5fd;overflow:hidden;text-overflow:ellipsis;min-width:0}

  /*
   * #page-host is the "fake viewport" for the injected app pages.
   *
   * KEY FIX: any element with a CSS transform (or will-change:transform)
   * becomes the CONTAINING BLOCK for position:fixed descendants — the W3C
   * spec says "fixed" resolves against the nearest transformed ancestor,
   * not the viewport. So the app's fixed header and sidebar anchor inside
   * this div instead of scrolling off-screen or hiding under the demo bar.
   *
   * We also give it overflow-y:auto so the app's own scrollable content
   * works, and top:var(--demo-bar-h) to sit flush below the demo bar.
   */
  #page-host{
    position: fixed;
    top: var(--demo-bar-h);
    left: 0; right: 0; bottom: 0;
    overflow-y: auto;
    overflow-x: hidden;
    /* The transform that makes this div the containing block for
       the app's position:fixed children: */
    transform: translateZ(0);
    /* belt-and-suspenders: contain also creates a containing block */
    contain: layout paint;
  }

  /* Ensure the app's root min-h-screen fills the host, not the real viewport */
  #page-host > div { min-height: 100%; }

  #demo-nav{position:fixed;top:0;right:-320px;width:300px;height:100vh;background:#0f172a;color:#cbd5e1;z-index:9100;transition:right .2s;overflow-y:auto;padding:16px;box-shadow:-4px 0 16px rgba(0,0,0,.3)}
  #demo-nav.open{right:0}
  #demo-nav .dg p{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;margin:14px 0 4px}
  #demo-nav .dg a{display:block;color:#e2e8f0;text-decoration:none;font-size:13px;padding:5px 8px;border-radius:6px}
  #demo-nav .dg a:hover{background:#1e293b}
  #demo-nav .dg a.active{background:#1d4ed8;color:#fff}
  #demo-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 18px;border-radius:8px;font:13px -apple-system,Segoe UI,sans-serif;opacity:0;transition:opacity .2s;z-index:9200;pointer-events:none;max-width:90vw;text-align:center}
  #demo-toast.show{opacity:.95}
  #demo-close{float:right;background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer}
</style>
</head>
<body>
<div id="demo-bar">
  <span class="badge">DEMO TĨNH</span>
  <strong>Quản lý gói thầu đã trúng</strong>
  <span style="flex:1;overflow:hidden;text-overflow:ellipsis">Dữ liệu thật từ gói GT-2026-001 · đăng nhập vai trò ADMIN · thao tác ghi đã tắt</span>
  <button id="demo-menu-btn">☰ Chọn màn hình</button>
  <span id="demo-current"></span>
</div>
<nav id="demo-nav"><button id="demo-close">✕</button><p style="font-weight:700;color:#fff;margin:4px 0 8px">Màn hình demo</p>${navHtml}</nav>
<div id="page-host"></div>
<div id="demo-toast"></div>
${templates.join("\n")}
<script>
(function(){
  /* ------------------------------------------------------------------
   * Measure the demo bar and expose its height as a CSS custom property
   * so #page-host (and anything that references --demo-bar-h) is sized
   * correctly without hard-coding a magic number.
   * ------------------------------------------------------------------ */
  var demoBar = document.getElementById("demo-bar");
  function syncBarHeight(){
    var h = demoBar.getBoundingClientRect().height;
    document.documentElement.style.setProperty("--demo-bar-h", h + "px");
  }
  syncBarHeight();
  // Re-sync if the bar wraps (narrow viewports)
  window.addEventListener("resize", syncBarHeight);

  var routes = { ${routeEntries.join(", ")} };
  var host = document.getElementById("page-host");
  var toastEl = document.getElementById("demo-toast");
  var currentEl = document.getElementById("demo-current");
  var nav = document.getElementById("demo-nav");
  var toastTimer;
  function toast(message){
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toastEl.classList.remove("show"); }, 2600);
  }
  function show(path){
    var route = routes[path];
    if(!route) return false;
    var tpl = document.getElementById(route.tpl);
    host.innerHTML = tpl.innerHTML;
    currentEl.textContent = "→ " + route.label;
    document.querySelectorAll("#demo-nav a").forEach(function(a){
      a.classList.toggle("active", a.getAttribute("data-demo-path") === path);
    });
    nav.classList.remove("open");
    // Scroll the page-host (the app's "viewport"), not window
    host.scrollTop = 0;
    return true;
  }
  document.getElementById("demo-menu-btn").addEventListener("click", function(){ nav.classList.add("open"); });
  document.getElementById("demo-close").addEventListener("click", function(){ nav.classList.remove("open"); });
  document.addEventListener("click", function(event){
    var link = event.target.closest ? event.target.closest("a") : null;
    if(link){
      var demoPath = link.getAttribute("data-demo-path");
      var pathname;
      if(demoPath){ pathname = demoPath; }
      else {
        try { pathname = new URL(link.href, location.href).pathname; } catch(e) { return; }
      }
      event.preventDefault();
      if(!show(pathname)){
        toast("Trang \\"" + pathname + "\\" không nằm trong bản demo tĩnh — có đầy đủ khi deploy bản thật.");
      }
      return;
    }
    var button = event.target.closest ? event.target.closest("button") : null;
    if(button && !button.closest("#demo-bar") && !button.closest("#demo-nav") && button.type !== "submit" && !button.closest("details")){
      toast("Bản demo tĩnh chỉ xem — thao tác này hoạt động trên bản deploy thật.");
    }
  }, true);
  document.addEventListener("submit", function(event){
    event.preventDefault();
    toast("Bản demo tĩnh chỉ xem — thao tác ghi (tạo/sửa/xác nhận) đã tắt.");
  }, true);
  show("/dashboard");
})();
</script>
</body>
</html>`;

  await mkdir("demo-static", { recursive: true });
  await writeFile("demo-static/index.html", shell, "utf8");
  console.log(
    `\n✓ demo-static/index.html (${Math.round(shell.length / 1024)} KB, ${pages.length} màn hình)`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
