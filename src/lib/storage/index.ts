import "server-only";
import { LocalStorageProvider } from "./local";
import { VercelBlobStorageProvider } from "./vercel-blob";
import type { StorageProvider } from "./types";

export function getStorageProvider(): StorageProvider {
  const provider = (process.env.STORAGE_PROVIDER ?? "local").trim().toLowerCase();

  if (provider === "local") {
    return new LocalStorageProvider();
  }

  if (provider === "vercel-blob") {
    return new VercelBlobStorageProvider();
  }

  throw new Error(
    `Storage provider "${provider}" is not supported. Use "local" or "vercel-blob".`
  );
}
