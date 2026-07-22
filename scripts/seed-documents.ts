import { prisma } from "../src/lib/db";
import { uploadDocument } from "../src/modules/documents/service";
import type { AuthContext } from "../src/modules/permissions/service";

async function buildCtx(email: string): Promise<AuthContext> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  return {
    userId: user.id, organizationId: user.organizationId, email: user.email,
    fullName: user.fullName, roleCodes: user.roles.map(r => r.role.code),
    permissionCodes: new Set(user.roles.flatMap(r => r.role.permissions.map(p => p.permission.code))),
    sessionId: "seed-docs",
  };
}

function fakePdf(title: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%% ${title}\n%%EOF`,
  );
}

async function main() {
  const ctx = await buildCtx("admin@demo.local");
  const tender = await prisma.tender.findFirstOrThrow({ where: { code: "GT-2026-001" } });
  const existing = await prisma.documentLink.count({
    where: { entityType: "Tender", entityId: tender.id },
  });
  if (existing > 0) { console.log("Đã có chứng từ — bỏ qua"); return; }

  await uploadDocument(ctx, {
    fileName: "HĐ-2026-015 bản ký.pdf", mimeType: "application/pdf",
    content: fakePdf("Hop dong 2026/015"), category: "HOP_DONG",
    description: "Bản scan hợp đồng có chữ ký hai bên",
    entityType: "Tender", entityId: tender.id,
  });
  await uploadDocument(ctx, {
    fileName: "Biên bản nghiệm thu đợt 1.pdf", mimeType: "application/pdf",
    content: fakePdf("Bien ban nghiem thu dot 1"), category: "BIEN_BAN",
    description: "AC-2026-0001 ký ngày 05/06/2026",
    entityType: "Tender", entityId: tender.id,
  });
  await uploadDocument(ctx, {
    fileName: "Bảo lãnh thực hiện HĐ - VCB.pdf", mimeType: "application/pdf",
    content: fakePdf("Bao lanh BL-VCB-2026-045"), category: "BAO_LANH",
    entityType: "Tender", entityId: tender.id,
  });
  console.log("✓ Đã upload 3 chứng từ mẫu");
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
