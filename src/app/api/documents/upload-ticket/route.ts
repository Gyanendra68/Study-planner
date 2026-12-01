import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import { getStorageProvider } from "@/lib/storage";
import {
  MAX_DOCUMENTS_PER_USER,
  PdfValidationError,
  validatePdfMetadata,
} from "@/lib/pdf/validate";
import type { StudyDocument } from "@/types/study";

const ticketSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(100).default("application/pdf"),
  sizeBytes: z.number().int().positive(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        {
          error: {
            code: "db/not-configured",
            message: "Server database access requires Firebase Admin credentials in .env.local.",
          },
        },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = ticketSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid PDF upload request." } },
        { status: 400 }
      );
    }

    const { sanitizedName } = validatePdfMetadata(parsed.data);

    const existingCountSnap = await db
      .collection("documents")
      .where("ownerUid", "==", auth.uid)
      .limit(MAX_DOCUMENTS_PER_USER)
      .get();

    if (existingCountSnap.size >= MAX_DOCUMENTS_PER_USER) {
      return NextResponse.json(
        {
          error: {
            code: "quota/documents-limit",
            message: `Free prototype limit reached (${MAX_DOCUMENTS_PER_USER} documents). Please delete an older PDF first.`,
          },
        },
        { status: 429 }
      );
    }

    const storage = getStorageProvider();
    const documentId = randomUUID();
    const storagePath = storage.buildStoragePath(auth.uid, documentId);
    const ticket = await storage.createUploadTicket({
      ownerUid: auth.uid,
      documentId,
      storagePath,
    });

    const now = new Date().toISOString();
    const document: StudyDocument = {
      documentId,
      ownerUid: auth.uid,
      fileName: sanitizedName,
      originalFileName: sanitizedName,
      storageProvider: storage.name,
      storagePath,
      mimeType: "application/pdf",
      sizeBytes: parsed.data.sizeBytes,
      status: "uploading",
      errorMessage: null,
      pageCount: 0,
      chunkCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection("documents").doc(documentId).set(document);

    return NextResponse.json({ document, ticket }, { status: 201 });
  } catch (error) {
    if (error instanceof PdfValidationError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: error.status }
      );
    }
    return authErrorResponse(error);
  }
}
