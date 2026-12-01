import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { StorageProvider, UploadTicket } from "./types";

function sanitizeSegment(segment: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(segment)) {
    throw new Error("Invalid storage path segment.");
  }
  return segment;
}

export class LocalStorageProvider implements StorageProvider {
  readonly name = "local" as const;
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    const configured = baseDir ?? process.env.LOCAL_STORAGE_DIR ?? ".local-storage/uploads";
    this.baseDir = path.resolve(process.cwd(), configured);
  }

  private resolveSafePath(storagePath: string): string {
    const normalized = storagePath.replace(/\\/g, "/");
    if (normalized.startsWith("/") || normalized.includes("..") || normalized.includes("\0")) {
      throw new Error("Unsafe storage path.");
    }
    const target = path.resolve(this.baseDir, normalized);
    if (!target.startsWith(this.baseDir + path.sep)) {
      throw new Error("Storage path escaped base directory.");
    }
    return target;
  }

  buildStoragePath(ownerUid: string, documentId: string): string {
    const safeUid = sanitizeSegment(ownerUid);
    const safeDocId = sanitizeSegment(documentId);
    return `${safeUid}/${safeDocId}.pdf`;
  }

  async createUploadTicket(params: {
    ownerUid: string;
    documentId: string;
    storagePath: string;
  }): Promise<UploadTicket> {
    return {
      provider: "local",
      storagePath: params.storagePath,
      uploadUrl: `/api/documents/${params.documentId}/upload`,
      method: "PUT",
    };
  }

  async saveFile(storagePath: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(storagePath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data);
  }

  async readFile(storagePath: string): Promise<Buffer> {
    const target = this.resolveSafePath(storagePath);
    return fs.readFile(target);
  }

  async deleteFile(storagePath: string): Promise<void> {
    const target = this.resolveSafePath(storagePath);
    await fs.rm(target, { force: true });
  }
}
