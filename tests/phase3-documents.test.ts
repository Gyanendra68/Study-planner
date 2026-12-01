import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PDF_SIZE_BYTES,
  PdfValidationError,
  assertPdfMagicBytes,
  sanitizeDisplayFileName,
  validatePdfMetadata,
} from "@/lib/pdf/validate";
import { chunkPagedText } from "@/lib/pdf/chunk";
import { LocalStorageProvider } from "@/lib/storage/local";

// --- Route handler mocks ---
const mockVerifyIdToken = vi.fn();
const mockExtractPdfPages = vi.fn();
const mockDocsStore = new Map<string, Record<string, unknown>>();
const mockChunksStore = new Map<string, Record<string, unknown>>();
const mockActivityStore = new Map<string, Record<string, unknown>>();

function makeMockDb() {
  const getCollectionMap = (name: string) => {
    if (name === "documents") return mockDocsStore;
    if (name === "documentChunks") return mockChunksStore;
    if (name === "activityEvents") return mockActivityStore;
    return new Map<string, Record<string, unknown>>();
  };

  const buildQuery = (name: string, filters: Array<{ field: string; value: unknown }> = [], lim = 100) => ({
    where(field: string, _op: string, value: unknown) {
      return buildQuery(name, [...filters, { field, value }], lim);
    },
    orderBy() {
      return buildQuery(name, filters, lim);
    },
    startAfter() {
      return buildQuery(name, filters, lim);
    },
    limit(n: number) {
      return buildQuery(name, filters, n);
    },
    async get() {
      const store = getCollectionMap(name);
      const matched = Array.from(store.entries())
        .filter(([, data]) => filters.every((f) => data[f.field] === f.value))
        .slice(0, lim)
        .map(([id, data]) => ({
          id,
          data: () => data,
          ref: {
            delete: async () => {
              store.delete(id);
            },
          },
        }));
      return {
        empty: matched.length === 0,
        size: matched.length,
        docs: matched,
      };
    },
  });

  return {
    collection(name: string) {
      const store = getCollectionMap(name);
      return {
        ...buildQuery(name),
        doc(id: string) {
          const ref = {
            _store: store,
            _id: id,
            async get() {
              const data = store.get(id);
              return { exists: Boolean(data), data: () => data };
            },
            async set(data: Record<string, unknown>) {
              store.set(id, data);
            },
            async update(patch: Record<string, unknown>) {
              const prev = store.get(id) ?? {};
              store.set(id, { ...prev, ...patch });
            },
            async delete() {
              store.delete(id);
            },
          };
          return ref;
        },
      };
    },
    batch() {
      const ops: Array<() => void> = [];
      return {
        set(ref: { _store: Map<string, Record<string, unknown>>; _id: string }, data: Record<string, unknown>) {
          ops.push(() => ref._store.set(ref._id, data));
        },
        delete(ref: { delete: () => Promise<void> }) {
          ops.push(() => {
            void ref.delete();
          });
        },
        async commit() {
          for (const op of ops) op();
        },
      };
    },
  };
}

const tempUploadRoot = fs.mkdtempSync(path.join(os.tmpdir(), "studypilot-test-uploads-"));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ verifyIdToken: mockVerifyIdToken }),
  getAdminDb: () => makeMockDb(),
}));

vi.mock("@/lib/storage", () => ({
  getStorageProvider: () => new LocalStorageProvider(tempUploadRoot),
}));

vi.mock("@/lib/pdf/extract", async () => {
  const actual = await vi.importActual<typeof import("@/lib/pdf/extract")>("@/lib/pdf/extract");
  return {
    ...actual,
    extractPdfPages: (...args: unknown[]) => mockExtractPdfPages(...args),
  };
});

import { POST as createUploadTicket } from "@/app/api/documents/upload-ticket/route";
import { PUT as uploadLocalPdf } from "@/app/api/documents/[id]/upload/route";
import { POST as processPdf } from "@/app/api/documents/[id]/process/route";
import { DELETE as deleteDoc, PATCH as renameDoc } from "@/app/api/documents/[id]/route";
import { PdfExtractionError } from "@/lib/pdf/extract";

describe("Phase 3 — Document Library, 10 MB PDF Upload & Extraction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocsStore.clear();
    mockChunksStore.clear();
    mockActivityStore.clear();
  });

  afterAll(() => {
    fs.rmSync(tempUploadRoot, { recursive: true, force: true });
  });

  it("validates allowed PDF types, 10 MB limit, and %PDF- signature", () => {
    expect(
      validatePdfMetadata({
        fileName: "Physics Ch 1.pdf",
        mimeType: "application/pdf",
        sizeBytes: MAX_PDF_SIZE_BYTES,
      }).sanitizedName
    ).toBe("Physics Ch 1.pdf");

    expect(() =>
      validatePdfMetadata({ fileName: "notes.docx", mimeType: "application/pdf", sizeBytes: 1000 })
    ).toThrow(PdfValidationError);

    expect(() =>
      validatePdfMetadata({ fileName: "notes.pdf", mimeType: "image/png", sizeBytes: 1000 })
    ).toThrow(PdfValidationError);

    expect(() =>
      validatePdfMetadata({
        fileName: "huge.pdf",
        mimeType: "application/pdf",
        sizeBytes: MAX_PDF_SIZE_BYTES + 1,
      })
    ).toThrow(/10 MB/);

    expect(() => assertPdfMagicBytes(Buffer.from("NOT_A_PDF"))).toThrow(/signature/);
    expect(() => assertPdfMagicBytes(Buffer.from("%PDF-1.7\nhello"))).not.toThrow();
    expect(sanitizeDisplayFileName("bad/name:test?.pdf")).toBe("bad name test .pdf");
  });

  it("prevents path traversal in LocalStorageProvider", async () => {
    const provider = new LocalStorageProvider(tempUploadRoot);
    expect(() => provider.buildStoragePath("../escape", "doc1")).toThrow();
    await expect(provider.readFile("../../etc/passwd")).rejects.toThrow();

    const key = provider.buildStoragePath("userA", "doc1");
    await provider.saveFile(key, Buffer.from("%PDF-1.4\ntest"));
    const read = await provider.readFile(key);
    expect(read.toString("ascii")).toContain("%PDF-1.4");
    await provider.deleteFile(key);
  });

  it("chunks paged text while preserving 1-based page numbers", () => {
    const page1 = "Photosynthesis converts light energy into chemical energy. ".repeat(25);
    const page2 = "Cellular respiration releases ATP in mitochondria.";
    const chunks = chunkPagedText([page1, page2], { maxChars: 400, overlapChars: 80 });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[chunks.length - 1].pageNumber).toBe(2);
  });

  it("runs full upload -> process -> rename -> delete flow and isolates User A from User B", async () => {
    mockVerifyIdToken.mockImplementation(async (token: string) => {
      if (token === "token-A") return { uid: "user-A", email: "a@edu.in", email_verified: true };
      if (token === "token-B") return { uid: "user-B", email: "b@edu.in", email_verified: true };
      throw new Error("bad token");
    });

    mockExtractPdfPages.mockResolvedValue({
      pageCount: 2,
      pages: [
        "Unit 1: Newton laws of motion explain inertia and force equals mass times acceleration.",
        "Unit 2: Conservation of momentum holds in closed systems without external force.",
      ],
      totalChars: 150,
    });

    // 1. Create upload ticket as User A
    const ticketRes = await createUploadTicket(
      new Request("http://localhost:3001/api/documents/upload-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: "Mechanics.pdf", mimeType: "application/pdf", sizeBytes: 2048 }),
      })
    );
    expect(ticketRes.status).toBe(201);
    const { document } = (await ticketRes.json()) as { document: { documentId: string } };
    const docId = document.documentId;

    // 2. Upload PDF binary as User A
    const pdfBytes = Buffer.from("%PDF-1.7\nFake binary content");
    const putRes = await uploadLocalPdf(
      new Request(`http://localhost:3001/api/documents/${docId}/upload`, {
        method: "PUT",
        headers: { Authorization: "Bearer token-A" },
        body: pdfBytes,
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(putRes.status).toBe(200);

    // 3. User B tries to rename or delete User A's document -> 403
    const forbiddenRename = await renameDoc(
      new Request(`http://localhost:3001/api/documents/${docId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-B", "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: "Hacked.pdf" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(forbiddenRename.status).toBe(403);

    const forbiddenDelete = await deleteDoc(
      new Request(`http://localhost:3001/api/documents/${docId}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer token-B" },
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(forbiddenDelete.status).toBe(403);

    // 4. Process PDF as User A -> creates chunks & activity event without raw text
    const procRes = await processPdf(
      new Request(`http://localhost:3001/api/documents/${docId}/process`, {
        method: "POST",
        headers: { Authorization: "Bearer token-A" },
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(procRes.status).toBe(200);
    const procJson = await procRes.json();
    expect(procJson.document.status).toBe("ready");
    expect(procJson.document.pageCount).toBe(2);
    expect(mockChunksStore.size).toBe(2);
    expect(mockActivityStore.size).toBe(1);

    // 5. Rename as User A -> 200
    const renameRes = await renameDoc(
      new Request(`http://localhost:3001/api/documents/${docId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: "Physics Mechanics.pdf" }),
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(renameRes.status).toBe(200);

    // 6. Delete as User A -> removes doc + chunks
    const delRes = await deleteDoc(
      new Request(`http://localhost:3001/api/documents/${docId}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer token-A" },
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(delRes.status).toBe(200);
    expect(mockDocsStore.has(docId)).toBe(false);
    expect(mockChunksStore.size).toBe(0);
  });

  it("marks scanned/empty PDFs as failed with recoverable 422 error", async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: "user-A", email: "a@edu.in", email_verified: true });
    mockExtractPdfPages.mockRejectedValue(
      new PdfExtractionError("pdf/no-readable-text", "No readable text was found.")
    );

    const ticketRes = await createUploadTicket(
      new Request("http://localhost:3001/api/documents/upload-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: "Scanned.pdf", mimeType: "application/pdf", sizeBytes: 512 }),
      })
    );
    const { document } = (await ticketRes.json()) as { document: { documentId: string } };

    await uploadLocalPdf(
      new Request(`http://localhost:3001/api/documents/${document.documentId}/upload`, {
        method: "PUT",
        headers: { Authorization: "Bearer token-A" },
        body: Buffer.from("%PDF-1.7\nimage-only"),
      }),
      { params: Promise.resolve({ id: document.documentId }) }
    );

    const procRes = await processPdf(
      new Request(`http://localhost:3001/api/documents/${document.documentId}/process`, {
        method: "POST",
        headers: { Authorization: "Bearer token-A" },
      }),
      { params: Promise.resolve({ id: document.documentId }) }
    );

    expect(procRes.status).toBe(422);
    expect(mockDocsStore.get(document.documentId)?.status).toBe("failed");
  });
});
