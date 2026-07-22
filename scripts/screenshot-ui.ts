import { mkdir } from "node:fs/promises";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { prisma } from "../src/lib/db";

const BASE = "http://127.0.0.1:3300";

async function main() {
  await mkdir("/tmp/ui-shots", { recursive: true });
  const tender = await prisma.tender.findFirstOrThrow({ where: { code: "GT-2026-001" } });

  const browser = await puppeteer.launch({
    args: [...chromium.args, "--lang=vi-VN"],
    executablePath: await chromium.executablePath(),
    headless: true,
    defaultViewport: { width: 1500, height: 900 },
  });
  const page = await browser.newPage();

  // login page (desktop)
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 800)); // font load
  await page.screenshot({ path: "/tmp/ui-shots/01-login.png" });

  // login
  await page.type("#email", "admin@demo.local");
  await page.type("#password", "Demo@2026");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0", timeout: 60000 }),
    page.click("button[type=submit]"),
  ]);

  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: "/tmp/ui-shots/02-dashboard.png", fullPage: true });

  await page.goto(`${BASE}/tenders/${tender.id}/items`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: "/tmp/ui-shots/03-items.png", fullPage: true });

  await page.goto(`${BASE}/alerts`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: "/tmp/ui-shots/04-alerts.png" });

  // ---- MOBILE (iPhone-ish 390×844) ----
  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mobile.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 500));
  await mobile.screenshot({ path: "/tmp/ui-shots/05-mobile-dashboard.png" });

  // open drawer
  await mobile.click('button[aria-label="Mở menu"]');
  await new Promise(r => setTimeout(r, 400));
  await mobile.screenshot({ path: "/tmp/ui-shots/06-mobile-drawer.png" });

  await mobile.goto(`${BASE}/tenders/${tender.id}/items`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 400));
  await mobile.screenshot({ path: "/tmp/ui-shots/07-mobile-items.png" });

  await browser.close();
  console.log("done");
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
