import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, authErrorResponse, requireAuth } from "@/lib/auth/server";
import { batchDeleteByQuery, logActivityEvent } from "@/lib/firebase/activity";
import { getStorageProvider } from "@/lib/storage";
import { assertPdfMagicBytes, PdfValidationError } from "@/lib/pdf/validate";
import { extractPdfPages, PdfExtractionError } from "@/lib/pdf/extract";
import { chunkPagedText } from "@/lib/pdf/chunk";
import type { StudyDocument } from "@/types/study";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let docRef: FirebaseFirestore.DocumentReference | null = null;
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

    const { id } = await context.params;
    docRef = db.collection("documents").doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "documents/not-found", message: "Document not found." } },
        { status: 404 }
      );
    }

    const doc = snap.data() as StudyDocument;
    assertOwnership(doc.ownerUid, auth.uid);

    await docRef.update({ status: "processing", updatedAt: new Date().toISOString() });

    const storage = getStorageProvider();
    const buffer = await storage.readFile(doc.storagePath);
    assertPdfMagicBytes(buffer);

    const extracted = await extractPdfPages(buffer);
    const chunks = chunkPagedText(extracted.pages);
    if (chunks.length === 0) {
      throw new PdfExtractionError(
        "pdf/no-readable-text",
        "No readable text was found in this PDF. It appears to be scanned or image-only."
      );
    }

    // Clear any prior chunks for idempotency
    await batchDeleteByQuery(
      db,
      db.collection("documentChunks").where("documentId", "==", id).where("ownerUid", "==", auth.uid)
    );

    const now = new Date().toISOString();
    for (let i = 0; i < chunks.length; i += 400) {
      const slice = chunks.slice(i, i + 400);
      const batch = db.batch();
      for (const chunk of slice) {
        const chunkId = randomUUID();
        batch.set(db.collection("documentChunks").doc(chunkId), {
          chunkId,
          documentId: id,
          ownerUid: auth.uid,
          pageNumber: chunk.pageNumber,
          chunkIndex: chunk.chunkIndex,
          text: chunk.text,
          charCount: chunk.charCount,
          createdAt: now,
        });
      }
      await batch.commit();
    }

    const updatedFields = {
      status: "ready" as const,
      errorMessage: null,
      pageCount: extracted.pageCount,
      chunkCount: chunks.length,
      sizeBytes: buffer.byteLength,
      updatedAt: new Date().toISOString(),
    };
    await docRef.update(updatedFields);

    await logActivityEvent({
      db,
      ownerUid: auth.uid,
      eventType: "document_uploaded",
      referenceId: id,
      label: doc.fileName,
      metadata: { pageCount: extracted.pageCount, chunkCount: chunks.length },
    });

    const updatedDoc: StudyDocument = { ...doc, ...updatedFields };
    return NextResponse.json({ document: updatedDoc });
  } catch (error) {
    if (error instanceof PdfExtractionError || error instanceof PdfValidationError) {
      if (docRef) {
        await docRef
          .update({
            status: "failed",
            errorMessage: error.message,
            updatedAt: new Date().toISOString(),
          })
          .catch(() => undefined);
      }
      const status = error instanceof PdfValidationError ? error.status : 422;
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status }
      );
    }
    return authErrorResponse(error);
  }
}
