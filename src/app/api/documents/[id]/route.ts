import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, authErrorResponse, requireAuth } from "@/lib/auth/server";
import { batchDeleteByQuery } from "@/lib/firebase/activity";
import { getStorageProvider } from "@/lib/storage";
import { sanitizeDisplayFileName } from "@/lib/pdf/validate";
import type { StudyDocument } from "@/types/study";

const renameSchema = z.object({
  fileName: z.string().trim().min(1).max(120),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = renameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please provide a valid file name." } },
        { status: 400 }
      );
    }

    const docRef = db.collection("documents").doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "documents/not-found", message: "Document not found." } },
        { status: 404 }
      );
    }

    const doc = snap.data() as StudyDocument;
    assertOwnership(doc.ownerUid, auth.uid);

    const sanitized = sanitizeDisplayFileName(parsed.data.fileName);
    const updatedAt = new Date().toISOString();
    await docRef.update({ fileName: sanitized, updatedAt });

    return NextResponse.json({
      document: { ...doc, fileName: sanitized, updatedAt },
    });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const docRef = db.collection("documents").doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "documents/not-found", message: "Document not found." } },
        { status: 404 }
      );
    }

    const doc = snap.data() as StudyDocument;
    assertOwnership(doc.ownerUid, auth.uid);

    // Best-effort delete stored PDF binary
    try {
      const storage = getStorageProvider();
      await storage.deleteFile(doc.storagePath);
    } catch {
      // Do not fail metadata cleanup if binary was already removed
    }

    // Cascade delete chunks & generated notes for this document
    await batchDeleteByQuery(
      db,
      db.collection("documentChunks").where("documentId", "==", id).where("ownerUid", "==", auth.uid)
    );
    await batchDeleteByQuery(
      db,
      db.collection("studyNotes").where("documentId", "==", id).where("ownerUid", "==", auth.uid)
    );

    await docRef.delete();

    return NextResponse.json({ deleted: true, documentId: id });
  } catch (error) {
    return authErrorResponse(error);
  }
}
