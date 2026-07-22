/**
 * Capture demo screenshots of the running app (localhost:3300) using
 * puppeteer-core + @sparticuz/chromium. Output: /tmp/shots/*.png
 * Run: pnpm exec tsx scripts/screenshot-demo.ts
 */
import { mkdir } from "node:fs/promises";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Page } from "puppeteer-core";
import { prisma } from "../src/lib/db";

const BASE = "http://localhost:3300";
const OUT = "/tmp/shots";

async function shoot(page: Page, path: string, name: string, fullPage = true) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 400));
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
  console.log(`✓ ${name}  (${path})`);
}

async function main() {
  await mkdir(OUT, { recursive: true });

  // Resolve demo entity ids
  const tender = await prisma.tender.findFirstOrThrow({
    where: { code: "GT-2026-001" },
  });
  const po = await prisma.purchaseOrder.findFirstOrThrow({
    where: { organizationId: tender.organizationId, orderNumber: { startsWith: "PO-" } },
    orderBy: { createdAt: "asc" },
  });
  const invoice = await prisma.salesInvoice.findFirstOrThrow({
    where: { tenderId: tender.id },
  });

  const browser = await puppeteer.launch({
    args: [...chromium.args, "--lang=vi-VN"],
    executablePath: await chromium.executablePath(),
    headless: true,
    defaultViewport: { width: 1500, height: 900 },
  });
  const page = await browser.newPage();

  // 1. Login page
  await shoot(page, "/login", "01-login", false);

  // Log in as admin
  await page.type("#email", "admin@demo.local");
  await page.type("#password", "Demo@2026");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0", timeout: 60000 }),
    page.click("button[type=submit]"),
  ]);
  console.log("✓ logged in");

  await shoot(page, "/dashboard", "02-dashboard");
  await shoot(page, "/tenders", "03-tenders-list");
  await shoot(page, `/tenders/${tender.id}`, "04-tender-overview");
  await shoot(page, `/tenders/${tender.id}/items`, "05-reconciliation");
  await shoot(page, `/tenders/${tender.id}/purchasing`, "06-tender-purchasing");
  await shoot(page, `/tenders/${tender.id}/deliveries`, "07-deliveries");
  await shoot(page, `/tenders/${tender.id}/acceptances`, "08-acceptances");
  await shoot(page, `/tenders/${tender.id}/invoicing`, "09-invoicing");
  await shoot(page, `/purchasing/${po.id}`, "10-po-detail");
  await shoot(page, `/invoices/${invoice.id}`, "11-invoice-detail");
  await shoot(page, "/finance", "12-finance-aging");

  await browser.close();
  console.log("\nDone — screenshots in /tmp/shots");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
