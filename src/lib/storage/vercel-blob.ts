import "server-only";
import { del, get, put } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { MAX_PDF_SIZE_BYTES } from "@/lib/pdf/validate";
import type { StorageProvider, UploadTicket } from "./types";

function sanitizeSegment(segment: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(segment)) {
    throw new Error("Invalid storage path segment.");
  }
  return segment;
}

export class VercelBlobStorageProvider implements StorageProvider {
  readonly name = "vercel-blob" as const;
  private readonly token: string;

  constructor(token?: string) {
    const resolved = (token ?? process.env.BLOB_READ_WRITE_TOKEN ?? "").trim();
    if (!resolved) {
      throw new Error(
        "BLOB_READ_WRITE_TOKEN is required when STORAGE_PROVIDER=vercel-blob."
      );
    }
    this.token = resolved;
  }

  buildStoragePath(ownerUid: string, documentId: string): string {
    const safeUid = sanitizeSegment(ownerUid);
    const safeDocId = sanitizeSegment(documentId);
    return `studypilot/${safeUid}/${safeDocId}.pdf`;
  }

  async createUploadTicket(params: {
    ownerUid: string;
    documentId: string;
    storagePath: string;
  }): Promise<UploadTicket> {
    const clientToken = await generateClientTokenFromReadWriteToken({
      token: this.token,
      pathname: params.storagePath,
      allowedContentTypes: ["application/pdf"],
      maximumSizeInBytes: MAX_PDF_SIZE_BYTES,
      validUntil: Date.now() + 5 * 60_000,
      addRandomSuffix: false,
      allowOverwrite: false,
    });

    return {
      provider: "vercel-blob",
      storagePath: params.storagePath,
      uploadUrl: "",
      method: "VERCEL_BLOB_CLIENT",
      clientToken,
    };
  }

  async saveFile(storagePath: string, data: Buffer): Promise<void> {
    await put(storagePath, data, {
      access: "private",
      contentType: "application/pdf",
      addRandomSuffix: false,
      allowOverwrite: true,
      token: this.token,
    });
  }

  async readFile(storagePath: string): Promise<Buffer> {
    const result = await get(storagePath, {
      access: "private",
      useCache: false,
      token: this.token,
    });

    if (!result || result.statusCode !== 200 || !result.stream) {
      throw new Error("Uploaded PDF could not be found in Vercel Blob.");
    }

    const reader = result.stream.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  async deleteFile(storagePath: string): Promise<void> {
    await del(storagePath, { token: this.token });
  }
}
