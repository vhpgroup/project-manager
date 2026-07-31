import { prisma } from "@/lib/db";
import {
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import {
  assertAllowedDocumentFile,
  resolveDocumentMimeType,
} from "./file-types";
import { buildStorageKey, getDocumentStorage } from "./storage";

const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20 MB

export const DOCUMENT_CATEGORIES = [
  { value: "HOP_DONG", label: "Hợp đồng / phụ lục" },
  { value: "HOA_DON", label: "Hóa đơn" },
  { value: "BIEN_BAN", label: "Biên bản giao nhận / nghiệm thu" },
  { value: "BAO_LANH", label: "Bảo lãnh" },
  { value: "CHUNG_TU_THANH_TOAN", label: "Chứng từ thanh toán" },
  { value: "KHAC", label: "Khác" },
] as const;

export interface UploadDocumentInput {
  fileName: string;
  mimeType: string;
  content: Buffer;
  category?: string;
  description?: string;
  /** Link ngay khi upload (vd Tender/{id}). */
  entityType?: string;
  entityId?: string;
}

export async function uploadDocument(
  ctx: AuthContext,
  input: UploadDocumentInput,
) {
  assertPermission(ctx, "document.write");

  if (input.content.length === 0) {
    throw new ValidationError("File rỗng");
  }
  if (input.content.length > MAX_DOCUMENT_BYTES) {
    throw new ValidationError("File vượt quá giới hạn 20MB");
  }
  const fileName = input.fileName.trim();
  if (!fileName) throw new ValidationError("Thiếu tên file");
  assertAllowedDocumentFile(fileName, input.mimeType);

  const storageKey = buildStorageKey(ctx.organizationId, fileName);
  await getDocumentStorage().put(storageKey, input.content);

  return prisma.$transaction(async (tx) => {
    const document = await tx.document.create({
      data: {
        organizationId: ctx.organizationId,
        fileName,
        storageKey,
        mimeType: resolveDocumentMimeType(fileName, input.mimeType),
        sizeBytes: input.content.length,
        category: input.category?.trim() || null,
        description: input.description?.trim() || null,
        uploadedById: ctx.userId,
      },
    });
    if (input.entityType && input.entityId) {
      await tx.documentLink.create({
        data: {
          organizationId: ctx.organizationId,
          documentId: document.id,
          entityType: input.entityType,
          entityId: input.entityId,
        },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: "document.upload",
      entityType: "Document",
      entityId: document.id,
      after: {
        fileName,
        sizeBytes: input.content.length,
        category: document.category,
        linkedTo: input.entityType
          ? `${input.entityType}:${input.entityId}`
          : null,
      },
    });
    return document;
  });
}

/** Documents linked to one entity (e.g. tab Chứng từ của tender). */
export async function listDocumentsFor(
  ctx: AuthContext,
  entityType: string,
  entityId: string,
) {
  assertPermission(ctx, "document.read");
  const links = await prisma.documentLink.findMany({
    where: { organizationId: ctx.organizationId, entityType, entityId },
    include: { document: true },
    orderBy: { document: { createdAt: "desc" } },
  });
  return links.map((link) => link.document);
}

/**
 * Authorized download: org-scoped lookup + document.read + audit entry with
 * downloader identity and timestamp (spec 10.9). Returns bytes + metadata.
 */
export async function downloadDocument(ctx: AuthContext, documentId: string) {
  assertPermission(ctx, "document.read");
  const document = await prisma.document.findFirst({
    where: { id: documentId, organizationId: ctx.organizationId },
  });
  if (!document) throw new NotFoundError("Chứng từ", documentId);

  const content = await getDocumentStorage().get(document.storageKey);

  await writeAuditLog(prisma, ctx, {
    action: "document.download",
    entityType: "Document",
    entityId: document.id,
    metadata: { fileName: document.fileName, sizeBytes: document.sizeBytes },
  });

  return { document, content };
}

export async function deleteDocument(ctx: AuthContext, documentId: string) {
  assertPermission(ctx, "document.write");
  const document = await prisma.document.findFirst({
    where: { id: documentId, organizationId: ctx.organizationId },
  });
  if (!document) throw new NotFoundError("Chứng từ", documentId);

  await prisma.$transaction(async (tx) => {
    await tx.document.delete({ where: { id: document.id } });
    await writeAuditLog(tx, ctx, {
      action: "document.delete",
      entityType: "Document",
      entityId: document.id,
      before: { fileName: document.fileName },
    });
  });
  await getDocumentStorage().remove(document.storageKey);
}
