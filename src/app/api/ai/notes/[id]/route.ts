import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { aiRouteErrorResponse } from "@/lib/ai/http";
import type { StudyNote } from "@/types/study";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = randomUUID();
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." }, requestId },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const ref = db.collection("studyNotes").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "notes/not-found", message: "Study note not found." }, requestId },
        { status: 404 }
      );
    }

    const note = snap.data() as StudyNote;
    assertOwnership(note.ownerUid, auth.uid);
    await ref.delete();

    return NextResponse.json({ deleted: true, noteId: id });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/ai/notes/[id]", error);
  }
}
