import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import { batchDeleteByQuery } from "@/lib/firebase/activity";
import { getStorageProvider } from "@/lib/storage";
import type { StudyDocument } from "@/types/study";

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    const adminAuth = getAdminAuth();
    if (!db || !adminAuth) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firebase Admin is not configured." } },
        { status: 503 }
      );
    }

    // 1. Delete stored PDF binaries owned by user
    const docsSnap = await db.collection("documents").where("ownerUid", "==", auth.uid).get();
    try {
      const storage = getStorageProvider();
      await Promise.all(
        docsSnap.docs.map((d) => {
          const doc = d.data() as StudyDocument;
          return storage.deleteFile(doc.storagePath).catch(() => undefined);
        })
      );
    } catch {
      // Continue metadata deletion even if storage provider is temporarily unavailable
    }

    // 2. Cascade delete all Firestore collections owned by user
    const ownedCollections = [
      "documentChunks",
      "documents",
      "studyNotes",
      "studyTasks",
      "quizAttempts",
      "flashcardSets",
      "activityEvents",
    ];
    for (const col of ownedCollections) {
      await batchDeleteByQuery(db, db.collection(col).where("ownerUid", "==", auth.uid));
    }

    await db.collection("users").doc(auth.uid).delete();

    // 3. Delete Firebase Auth user record
    await adminAuth.deleteUser(auth.uid);

    return NextResponse.json({ deleted: true, uid: auth.uid });
  } catch (error) {
    return authErrorResponse(error);
  }
}
