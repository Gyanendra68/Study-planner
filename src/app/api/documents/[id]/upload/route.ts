import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, authErrorResponse, requireAuth } from "@/lib/auth/server";
import { getStorageProvider } from "@/lib/storage";
import { assertPdfMagicBytes, PdfValidationError } from "@/lib/pdf/validate";
import type { StudyDocument } from "@/types/study";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const arrayBuffer = await request.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    assertPdfMagicBytes(buffer);

    const storage = getStorageProvider();
    await storage.saveFile(doc.storagePath, buffer);

    await docRef.update({
      sizeBytes: buffer.byteLength,
      status: "processing",
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, sizeBytes: buffer.byteLength });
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
