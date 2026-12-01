import "server-only";
import { LocalStorageProvider } from "./local";
import type { StorageProvider } from "./types";

export function getStorageProvider(): StorageProvider {
  const provider = (process.env.STORAGE_PROVIDER ?? "local").trim().toLowerCase();

  if (provider === "local") {
    return new LocalStorageProvider();
  }

  throw new Error(
    `Storage provider "${provider}" is not enabled yet. Keep STORAGE_PROVIDER=local during development or configure production credentials in Phase 7.`
  );
}
