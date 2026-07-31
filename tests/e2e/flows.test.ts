import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";

/**
 * Critical E2E flows through the real production server + real browser:
 * login, customer/tender creation via UI, reconciliation rendering, and
 * server-side RBAC (VIEWER blocked from finance pages).
 */

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3400";
const PASSWORD = "E2e@Password1";

let browser: Browser;
let adminEmail: string;
let viewerEmail: string;

async function login(page: Page, email: string): Promise<void> {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("#email", email);
  await page.type("#password", PASSWORD);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0", timeout: 60000 }),
    page.click("button[type=submit]"),
  ]);
}

/**
 * Sparticuz chromium runs single-process (no extra browser contexts), so
 * session isolation is done by clearing cookies before each page.
 */
async function newPage(): Promise<Page> {
  const page = await browser.newPage();
  const client = await page.createCDPSession();
  await client.send("Network.clearBrowserCookies");
  page.setDefaultTimeout(60000);
  return page;
}

beforeAll(async () => {
  await ensureRbacSynced();
  await resetBusinessData();

  const org = await createTestOrganization("E2E");
  const admin = await createTestUser({
    organizationId: org.id,
    roleCodes: ["ADMIN"],
    password: PASSWORD,
    fullName: "E2E Admin",
  });
  const viewer = await createTestUser({
    organizationId: org.id,
    roleCodes: ["VIEWER"],
    password: PASSWORD,
    fullName: "E2E Viewer",
  });
  adminEmail = admin.email;
  viewerEmail = viewer.email;

  browser = await puppeteer.launch({
    args: [...chromium.args, "--lang=vi-VN"],
    executablePath: await chromium.executablePath(),
    headless: true,
    defaultViewport: { width: 1400, height: 900 },
  });
});

afterAll(async () => {
  await browser?.close();
});

describe("critical E2E flows", () => {
  it("rejects wrong credentials with a visible error", async () => {
    const page = await newPage();
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await page.type("#email", adminEmail);
    await page.type("#password", "sai-mat-khau");
    await page.click("button[type=submit]");
    await page.waitForSelector('[role="alert"]', { timeout: 30000 });
    const alert = await page.$eval('[role="alert"]', (el) => el.textContent);
    expect(alert).toContain("không đúng");
    await page.close();
  });

  it("logs in and lands on the dashboard", async () => {
    const page = await newPage();
    await login(page, adminEmail);
    expect(page.url()).toContain("/dashboard");
    const heading = await page.$eval("h1", (el) => el.textContent);
    expect(heading).toContain("Tổng quan");
    await page.close();
  });

  it("creates a customer and a tender with an item through the UI, then sees correct reconciliation", async () => {
    const page = await newPage();
    await login(page, adminEmail);

    // --- create customer ---
    await page.goto(`${BASE}/customers/new`, { waitUntil: "networkidle0" });
    await page.type("#code", "KH-E2E");
    await page.type("#name", "Khách hàng E2E");
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("main button[type=submit]"),
    ]);
    expect(page.url()).toMatch(/\/customers\/[a-z0-9]+/);

    // --- create tender ---
    await page.goto(`${BASE}/tenders/new`, { waitUntil: "networkidle0" });
    await page.type("#code", "GT-E2E-001");
    await page.select(
      "#customerId",
      await page.$eval(
        "#customerId option:nth-child(2)",
        (el) => (el as HTMLOptionElement).value,
      ),
    );
    await page.type("#name", "Gói thầu E2E");
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("main button[type=submit]"),
    ]);
    expect(page.url()).toMatch(/\/tenders\/[a-z0-9]+$/);
    const tenderUrl = page.url();

    // --- add an item ---
    await page.goto(`${tenderUrl}/items/new`, { waitUntil: "networkidle0" });
    await page.type("#itemCode", "E2E-01");
    await page.type("#itemName", "Thiết bị E2E");
    await page.type("#unit", "Cái");
    await page.type("#contractQuantity", "5");
    await page.type("#unitPriceExcludingTax", "2000000");
    // taxRate has default 10
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("main button[type=submit]"),
    ]);

    // --- reconciliation shows the row with computed money ---
    expect(page.url()).toContain("/items");
    const body = await page.$eval("body", (el) => el.textContent ?? "");
    expect(body).toContain("E2E-01");
    expect(body).toContain("Thiết bị E2E");
    // 5 × 2,000,000 × 1.1 = 11,000,000 (formatted vi-VN)
    expect(body).toContain("11.000.000");
    expect(body).toContain("Chưa đặt mua");
    await page.close();
  });

  it("VIEWER: finance nav hidden and /finance blocked server-side", async () => {
    const page = await newPage();
    await login(page, viewerEmail);

    const navText = await page.$eval("aside", (el) => el.textContent ?? "");
    expect(navText).not.toContain("Công nợ");
    expect(navText).not.toContain("Mua hàng");

    // direct navigation is rejected by the server (redirect to /forbidden)
    await page.goto(`${BASE}/finance`, { waitUntil: "networkidle0" });
    expect(page.url()).toContain("/forbidden");

    // dashboard shows no financial KPIs for viewer
    await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
    const body = await page.$eval("body", (el) => el.textContent ?? "");
    expect(body).toContain("chỉ hiển thị với vai trò có quyền xem tài chính");
    expect(body).not.toContain("Dòng tiền ròng");
    await page.close();
  });

  it("logout revokes the session", async () => {
    const page = await newPage();
    await login(page, adminEmail);
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("aside form button[type=submit]"),
    ]);
    expect(page.url()).toContain("/login");
    // back to a protected page → redirected to login
    await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
    expect(page.url()).toContain("/login");
    await page.close();
  });

  it("serves security headers on every response (production build)", async () => {
    const response = await fetch(`${BASE}/login`);
    expect(response.status).toBe(200);

    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    // production build must NOT allow eval
    expect(csp).not.toContain("unsafe-eval");

    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(response.headers.get("strict-transport-security")).toContain(
      "max-age=",
    );
    expect(response.headers.get("x-powered-by")).toBeNull();
  });

  it("health probe answers without a session (for Docker/Coolify)", async () => {
    const response = await fetch(`${BASE}/api/health`, { redirect: "manual" });
    expect(response.status).toBe(200); // no redirect to /login
    const body = (await response.json()) as { status: string; db: string };
    expect(body).toEqual({ status: "ok", db: "up" });
  });
});
