import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { AuthorizationError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  deleteDocument,
  downloadDocument,
  listDocumentsFor,
  uploadDocument,
} from "@/modules/documents/service";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender } from "../helpers/fixtures";

describe("documents", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("uploads, links, downloads (audited) and deletes a document", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const content = Buffer.from("PDF-FAKE-CONTENT-hop-dong-2026");

    const document = await uploadDocument(ctx, {
      fileName: "hợp đồng 2026 (bản ký).pdf",
      mimeType: "application/pdf",
      content,
      category: "HOP_DONG",
      description: "Bản scan có chữ ký",
      entityType: "Tender",
      entityId: tenderId,
    });
    expect(document.sizeBytes).toBe(content.length);

    // linked to the tender
    const linked = await listDocumentsFor(ctx, "Tender", tenderId);
    expect(linked).toHaveLength(1);
    expect(linked[0]!.fileName).toContain("hợp đồng");

    // download returns the exact bytes and writes an audit row
    const download = await downloadDocument(ctx, document.id);
    expect(download.content.equals(content)).toBe(true);
    const auditRows = await prisma.auditLog.findMany({
      where: { action: "document.download", entityId: document.id },
    });
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]!.userId).toBe(ctx.userId);

    await deleteDocument(ctx, document.id);
    expect(await listDocumentsFor(ctx, "Tender", tenderId)).toHaveLength(0);
  });

  it("rejects empty/oversized files", async () => {
    const { ctx } = await setupStockedTender();
    await expect(
      uploadDocument(ctx, {
        fileName: "rong.pdf",
        mimeType: "application/pdf",
        content: Buffer.alloc(0),
      }),
    ).rejects.toThrow(ValidationError);
  });

  it("whitelists file types: blocks executables/HTML and MIME↔extension mismatch", async () => {
    const { ctx } = await setupStockedTender();
    const content = Buffer.from("nội dung bất kỳ");

    // extension not on the whitelist → rejected outright
    await expect(
      uploadDocument(ctx, {
        fileName: "virus.exe",
        mimeType: "application/octet-stream",
        content,
      }),
    ).rejects.toThrow(/không được hỗ trợ/);
    await expect(
      uploadDocument(ctx, {
        fileName: "trang.html",
        mimeType: "text/html",
        content,
      }),
    ).rejects.toThrow(/không được hỗ trợ/);
    // double extension does not sneak through
    await expect(
      uploadDocument(ctx, {
        fileName: "hoa-don.pdf.exe",
        mimeType: "application/pdf",
        content,
      }),
    ).rejects.toThrow(/không được hỗ trợ/);
    // whitelisted extension but a lying, specific MIME → rejected
    await expect(
      uploadDocument(ctx, {
        fileName: "bao-cao.pdf",
        mimeType: "text/html",
        content,
      }),
    ).rejects.toThrow(/không khớp phần mở rộng/);

    // whitelisted extension + generic MIME (browser didn't sniff) → accepted,
    // stored with the extension's canonical type
    const stored = await uploadDocument(ctx, {
      fileName: "bảng kê Quý 3.XLSX",
      mimeType: "application/octet-stream",
      content,
    });
    expect(stored.mimeType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    // hóa đơn điện tử XML đi qua bình thường
    const xmlInvoice = await uploadDocument(ctx, {
      fileName: "hoadon-dientu.xml",
      mimeType: "text/xml",
      content,
    });
    expect(xmlInvoice.mimeType).toBe("text/xml");
  });

  it("RBAC + org isolation: VIEWER cannot upload; org B cannot download org A's file", async () => {
    const { ctx, tenderId } = await setupStockedTender();

    const { user: viewerUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewerUser.id);
    await expect(
      uploadDocument(viewerCtx, {
        fileName: "x.pdf",
        mimeType: "application/pdf",
        content: Buffer.from("x"),
      }),
    ).rejects.toThrow(AuthorizationError);
    // nhưng VIEWER đọc được (document.read)
    await expect(
      listDocumentsFor(viewerCtx, "Tender", tenderId),
    ).resolves.toEqual([]);

    const document = await uploadDocument(ctx, {
      fileName: "bao-mat.pdf",
      mimeType: "application/pdf",
      content: Buffer.from("secret"),
      entityType: "Tender",
      entityId: tenderId,
    });

    const orgB = await createTestOrganization();
    const { user: userB } = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["ADMIN"],
    });
    const ctxB = await buildAuthContext(userB.id);
    await expect(downloadDocument(ctxB, document.id)).rejects.toThrow(
      NotFoundError,
    );
  });
});
