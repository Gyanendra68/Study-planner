import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { logActivityEvent } from "@/lib/firebase/activity";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { selectRepresentativeChunks } from "@/lib/ai/retrieval";
import { RESPONSIBLE_AI_DISCLAIMER, buildFlashcardsPrompt } from "@/lib/ai/prompts";
import { generatedFlashcardsSchema } from "@/lib/ai/schemas";
import { generateStructuredJsonWithGemini } from "@/lib/ai/gemini";
import { aiRouteErrorResponse, safeLogAiEvent } from "@/lib/ai/http";
import type { DocumentChunk, FlashcardSet, StudyDocument } from "@/types/study";

const createFlashcardsSchema = z
  .object({
    documentId: z.string().trim().min(1).optional(),
    topic: z.string().trim().min(2).max(120).optional(),
    cardCount: z.number().int().min(3).max(20).default(8),
    language: z.enum(["en", "hi"]).default("en"),
  })
  .refine((d) => Boolean(d.documentId || d.topic), {
    message: "Please choose a document or enter a topic.",
  });

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? 12);
    const pageLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 25) : 12;

    const snap = await db
      .collection("flashcardSets")
      .where("ownerUid", "==", auth.uid)
      .orderBy("createdAt", "desc")
      .limit(pageLimit)
      .get();

    const sets = snap.docs.map((d) => d.data() as FlashcardSet);
    return NextResponse.json({ sets });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/flashcards", error);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  const route = "/api/flashcards";

  try {
    const auth = await requireAuth(request);
    const rate = checkRateLimit(`${auth.uid}:ai`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "rate-limit/exceeded",
            message: `Too many AI requests. Please wait ${rate.retryAfterSeconds}s.`,
          },
          requestId,
        },
        { status: 429 }
      );
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." }, requestId },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createFlashcardsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please select a document or enter a topic." }, requestId },
        { status: 400 }
      );
    }

    const { documentId, topic, cardCount, language } = parsed.data;
    let chunks: DocumentChunk[] | undefined;
    let resolvedTopic = topic ?? "";

    if (documentId) {
      const docSnap = await db.collection("documents").doc(documentId).get();
      if (!docSnap.exists) {
        return NextResponse.json(
          { error: { code: "documents/not-found", message: "Document not found." }, requestId },
          { status: 404 }
        );
      }
      const doc = docSnap.data() as StudyDocument;
      assertOwnership(doc.ownerUid, auth.uid);
      if (doc.status !== "ready") {
        return NextResponse.json(
          { error: { code: "documents/not-ready", message: "Document is not ready yet." }, requestId },
          { status: 409 }
        );
      }

      const chunksSnap = await db
        .collection("documentChunks")
        .where("documentId", "==", documentId)
        .where("ownerUid", "==", auth.uid)
        .orderBy("chunkIndex", "asc")
        .limit(400)
        .get();

      chunks = selectRepresentativeChunks(
        chunksSnap.docs.map((d) => d.data() as DocumentChunk),
        12_000
      );
      resolvedTopic = doc.fileName;
    }

    const prompt = buildFlashcardsPrompt({
      topicOrDocName: resolvedTopic,
      chunks,
      cardCount,
      language,
    });

    const generated = await generateStructuredJsonWithGemini({
      systemInstruction: prompt.systemInstruction,
      userPrompt: prompt.userPrompt,
      schema: generatedFlashcardsSchema,
    });

    const now = new Date().toISOString();
    const setId = randomUUID();
    const set: FlashcardSet = {
      setId,
      ownerUid: auth.uid,
      documentId: documentId ?? null,
      title: generated.title || resolvedTopic,
      language,
      cards: generated.cards.slice(0, cardCount).map((c, idx) => ({
        id: `fc_${idx + 1}`,
        question: c.question,
        answer: c.answer,
        status: "new",
      })),
      createdAt: now,
      updatedAt: now,
    };

    await db.collection("flashcardSets").doc(setId).set(set);
    await logActivityEvent({
      db,
      ownerUid: auth.uid,
      eventType: "flashcards_generated",
      referenceId: setId,
      label: set.title,
      metadata: { cardCount: set.cards.length },
    });

    safeLogAiEvent({ requestId, route, status: 201, category: "flashcards-created" });
    return NextResponse.json(
      { set, disclaimer: RESPONSIBLE_AI_DISCLAIMER[language], requestId },
      { status: 201 }
    );
  } catch (error) {
    return aiRouteErrorResponse(requestId, route, error);
  }
}
