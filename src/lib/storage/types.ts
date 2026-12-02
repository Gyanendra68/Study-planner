export interface UploadTicket {
  provider: "local" | "vercel-blob" | "supabase" | "firebase";
  storagePath: string;
  uploadUrl: string;
  method: "PUT" | "VERCEL_BLOB_CLIENT";
  clientToken?: string;
}

export interface StorageProvider {
  readonly name: "local" | "vercel-blob" | "supabase" | "firebase";
  buildStoragePath(ownerUid: string, documentId: string): string;
  createUploadTicket(params: {
    ownerUid: string;
    documentId: string;
    storagePath: string;
  }): Promise<UploadTicket>;
  saveFile(storagePath: string, data: Buffer): Promise<void>;
  readFile(storagePath: string): Promise<Buffer>;
  deleteFile(storagePath: string): Promise<void>;
}
