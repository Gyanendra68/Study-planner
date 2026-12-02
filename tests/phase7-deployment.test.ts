import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateClientToken = vi.fn();
const mockPut = vi.fn();
const mockGet = vi.fn();
const mockDel = vi.fn();

vi.mock("@vercel/blob/client", () => ({
  generateClientTokenFromReadWriteToken: (...args: unknown[]) => mockGenerateClientToken(...args),
}));

vi.mock("@vercel/blob", () => ({
  put: (...args: unknown[]) => mockPut(...args),
  get: (...args: unknown[]) => mockGet(...args),
  del: (...args: unknown[]) => mockDel(...args),
}));

import { VercelBlobStorageProvider } from "@/lib/storage/vercel-blob";
import { getStorageProvider } from "@/lib/storage";
import { GET as getHealth } from "@/app/api/health/route";

describe("Phase 7 — Production Storage & Deployment Preparation", () => {
  const originalStorageProvider = process.env.STORAGE_PROVIDER;
  const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.STORAGE_PROVIDER;
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(() => {
    if (originalStorageProvider !== undefined) process.env.STORAGE_PROVIDER = originalStorageProvider;
    else delete process.env.STORAGE_PROVIDER;
    if (originalBlobToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  it("defaults to LocalStorageProvider when STORAGE_PROVIDER is unset or local", () => {
    expect(getStorageProvider().name).toBe("local");
    process.env.STORAGE_PROVIDER = "local";
    expect(getStorageProvider().name).toBe("local");
  });

  it("issues private direct client upload tokens for 10 MB PDFs in VercelBlobStorageProvider", async () => {
    mockGenerateClientToken.mockResolvedValueOnce("vercel_blob_client_token_123");
    process.env.STORAGE_PROVIDER = "vercel-blob";
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";

    const provider = getStorageProvider();
    expect(provider.name).toBe("vercel-blob");

    const storagePath = provider.buildStoragePath("user-1", "doc-1");
    expect(storagePath).toBe("studypilot/user-1/doc-1.pdf");

    const ticket = await provider.createUploadTicket({
      ownerUid: "user-1",
      documentId: "doc-1",
      storagePath,
    });
    expect(ticket.method).toBe("VERCEL_BLOB_CLIENT");
    expect(ticket.clientToken).toBe("vercel_blob_client_token_123");
    expect(mockGenerateClientToken).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "studypilot/user-1/doc-1.pdf",
        allowedContentTypes: ["application/pdf"],
        maximumSizeInBytes: 10 * 1024 * 1024,
      })
    );

    // Read private blob stream into Buffer
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(Buffer.from("%PDF-1.7\nhello")));
        controller.close();
      },
    });
    mockGet.mockResolvedValueOnce({ statusCode: 200, stream });
    const buf = await provider.readFile(storagePath);
    expect(buf.toString("ascii")).toBe("%PDF-1.7\nhello");

    await provider.deleteFile(storagePath);
    expect(mockDel).toHaveBeenCalledWith(storagePath, { token: "vercel_blob_rw_test_token" });
  });

  it("throws clearly when vercel-blob is selected without BLOB_READ_WRITE_TOKEN", () => {
    process.env.STORAGE_PROVIDER = "vercel-blob";
    expect(() => new VercelBlobStorageProvider()).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });

  it("exposes /api/health boolean status without leaking any secrets", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ok");
    expect(typeof json.services.firebaseClient).toBe("boolean");
    expect(typeof json.services.geminiAi).toBe("boolean");
    const serialized = JSON.stringify(json);
    expect(serialized).not.toContain("AQ.Ab8RN6");
    expect(serialized).not.toContain("BEGIN PRIVATE KEY");
  });

  it("validates vercel.json, firebase.json, and DEPLOYMENT.md presence", () => {
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"));
    expect(vercelCfg.framework).toBe("nextjs");
    expect(vercelCfg.functions["src/app/api/ai/**/*.ts"].maxDuration).toBe(60);

    const firebaseCfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "firebase.json"), "utf8"));
    expect(firebaseCfg.firestore.rules).toBe("firestore.rules");
    expect(firebaseCfg.firestore.indexes).toBe("firestore.indexes.json");

    expect(fs.existsSync(path.join(process.cwd(), "DEPLOYMENT.md"))).toBe(true);
  });
});
