"use server";

import { revalidatePath } from "next/cache";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import { deleteDocument, uploadDocument } from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

export async function uploadDocumentAction(
  entityType: string,
  entityId: string,
  revalidate: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new ValidationError("Vui lòng chọn file");
    }
    await uploadDocument(ctx, {
      fileName: file.name,
      mimeType: file.type,
      content: Buffer.from(await file.arrayBuffer()),
      category: formString(formData, "category"),
      description: formString(formData, "description"),
      entityType,
      entityId,
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(revalidate);
  return { ok: true };
}

export async function deleteDocumentAction(
  documentId: string,
  revalidate: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteDocument(ctx, documentId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(revalidate);
  return { ok: true };
}
