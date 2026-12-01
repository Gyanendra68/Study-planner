import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { logActivityEvent } from "@/lib/firebase/activity";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { selectRepresentativeChunks } from "@/lib/ai/retrieval";
import { RESPONSIBLE_AI_DISCLAIMER, buildNotesPrompt } from "@/lib/ai/prompts";
import { generatedNotesSchema } from "@/lib/ai/schemas";
import { generateStructuredJsonWithGemini } from "@/lib/ai/gemini";
import { aiRouteErrorResponse, safeLogAiEvent } from "@/lib/ai/http";
import type { DocumentChunk, StudyDocument, StudyNote } from "@/types/study";

const createNotesSchema = z.object({
  documentId: z.string().trim().min(1),
  language: z.enum(["en", "hi"]).default("en"),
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
    const rawLimit = Number(searchParams.get("limit") ?? 10);
    const pageLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 25) : 10;

    const snap = await db
      .collection("studyNotes")
      .where("ownerUid", "==", auth.uid)
      .orderBy("createdAt", "desc")
      .limit(pageLimit)
      .get();

    const notes = snap.docs.map((d) => d.data() as StudyNote);
    return NextResponse.json({ notes });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/ai/notes", error);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  const route = "/api/ai/notes";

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
    const parsed = createNotesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please select a document." }, requestId },
        { status: 400 }
      );
    }

    const { documentId, language } = parsed.data;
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

    const chunks = chunksSnap.docs.map((d) => d.data() as DocumentChunk);
    const sample = selectRepresentativeChunks(chunks, 14_000);
    if (sample.length === 0) {
      return NextResponse.json(
        { error: { code: "documents/empty-text", message: "No extracted text found for this document." }, requestId },
        { status: 422 }
      );
    }

    const prompt = buildNotesPrompt({ documentName: doc.fileName, chunks: sample, language });
    const generated = await generateStructuredJsonWithGemini({
      systemInstruction: prompt.systemInstruction,
      userPrompt: prompt.userPrompt,
      schema: generatedNotesSchema,
    });

    const pagesFromSample = Array.from(
      new Set(sample.map((c) => c.pageNumber).filter((p): p is number => typeof p === "number"))
    ).sort((a, b) => a - b);

    const noteId = randomUUID();
    const note: StudyNote = {
      noteId,
      ownerUid: auth.uid,
      documentId,
      documentName: doc.fileName,
      language,
      summary: generated.summary,
      keyConcepts: generated.keyConcepts,
      revisionBullets: generated.revisionBullets,
      sourcePages: generated.sourcePages.length > 0 ? generated.sourcePages : pagesFromSample,
      createdAt: new Date().toISOString(),
    };

    await db.collection("studyNotes").doc(noteId).set(note);
    await logActivityEvent({
      db,
      ownerUid: auth.uid,
      eventType: "notes_generated",
      referenceId: noteId,
      label: doc.fileName,
    });

    safeLogAiEvent({ requestId, route, status: 201, category: "notes-created" });
    return NextResponse.json(
      { note, disclaimer: RESPONSIBLE_AI_DISCLAIMER[language], requestId },
      { status: 201 }
    );
  } catch (error) {
    return aiRouteErrorResponse(requestId, route, error);
  }
}
