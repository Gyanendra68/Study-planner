import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { aiRouteErrorResponse } from "@/lib/ai/http";
import type { FlashcardSet } from "@/types/study";

const updateCardSchema = z.object({
  cardId: z.string().trim().min(1),
  status: z.enum(["new", "known", "needs_review"]),
});

export async function PATCH(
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
    const body = await request.json().catch(() => null);
    const parsed = updateCardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid flashcard status update." }, requestId },
        { status: 400 }
      );
    }

    const ref = db.collection("flashcardSets").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "flashcards/not-found", message: "Flashcard deck not found." }, requestId },
        { status: 404 }
      );
    }

    const set = snap.data() as FlashcardSet;
    assertOwnership(set.ownerUid, auth.uid);

    const updatedCards = set.cards.map((card) =>
      card.id === parsed.data.cardId ? { ...card, status: parsed.data.status } : card
    );
    const updatedAt = new Date().toISOString();

    await ref.update({ cards: updatedCards, updatedAt });
    return NextResponse.json({ set: { ...set, cards: updatedCards, updatedAt } });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/flashcards/[id]", error);
  }
}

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
    const ref = db.collection("flashcardSets").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "flashcards/not-found", message: "Flashcard deck not found." }, requestId },
        { status: 404 }
      );
    }

    const set = snap.data() as FlashcardSet;
    assertOwnership(set.ownerUid, auth.uid);
    await ref.delete();

    return NextResponse.json({ deleted: true, setId: id });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/flashcards/[id]", error);
  }
}
