import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Pluggable document storage. The MVP ships a local-disk backend (a mounted
 * Docker volume in production). An S3-compatible backend is the designated
 * extension point: implement DocumentStorage against the bucket API and
 * switch the factory on env vars — no service code changes needed.
 * Files are NEVER exposed via permanent public URLs; the download route
 * authorizes every request (see /api/documents/[documentId]).
 */
export interface DocumentStorage {
  put(key: string, content: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const STORAGE_ROOT = process.env.DOCUMENT_STORAGE_DIR ?? "storage/documents";

class LocalDiskStorage implements DocumentStorage {
  private resolve(key: string): string {
    // keys are generated internally (hex/uuid + safe name) — still, block traversal
    if (key.includes("..") || path.isAbsolute(key)) {
      throw new Error("Invalid storage key");
    }
    return path.join(process.cwd(), STORAGE_ROOT, key);
  }

  async put(key: string, content: Buffer): Promise<void> {
    const filePath = this.resolve(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content);
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async remove(key: string): Promise<void> {
    await unlink(this.resolve(key)).catch(() => undefined);
  }
}

let storageInstance: DocumentStorage | null = null;

export function getDocumentStorage(): DocumentStorage {
  if (!storageInstance) {
    // Extension point: return an S3 adapter when S3_* env vars are set.
    storageInstance = new LocalDiskStorage();
  }
  return storageInstance;
}

/** Build a collision-free storage key: {orgId}/{random}-{safe-filename}. */
export function buildStorageKey(organizationId: string, fileName: string): string {
  const safeName = fileName
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .slice(-100);
  return `${organizationId}/${randomBytes(8).toString("hex")}-${safeName}`;
}

export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}
