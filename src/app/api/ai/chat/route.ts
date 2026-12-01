import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { logActivityEvent } from "@/lib/firebase/activity";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { retrieveRelevantChunks } from "@/lib/ai/retrieval";
import {
  NOT_FOUND_IN_DOCUMENT_MESSAGE,
  RESPONSIBLE_AI_DISCLAIMER,
  buildDocumentChatPrompt,
  buildTutorChatPrompt,
} from "@/lib/ai/prompts";
import { generateTextWithGemini } from "@/lib/ai/gemini";
import { aiRouteErrorResponse, safeLogAiEvent } from "@/lib/ai/http";
import type { DocumentChunk, StudyDocument } from "@/types/study";

const chatRequestSchema = z.object({
  mode: z.enum(["document", "tutor"]),
  documentId: z.string().trim().min(1).optional(),
  question: z.string().trim().min(2).max(1200),
  language: z.enum(["en", "hi"]).default("en"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1500),
      })
    )
    .max(6)
    .optional(),
});

export async function POST(request: Request) {
  const requestId = randomUUID();
  const route = "/api/ai/chat";

  try {
    const auth = await requireAuth(request);
    const rate = checkRateLimit(`${auth.uid}:ai`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "rate-limit/exceeded",
            message: `Too many AI requests. Please wait ${rate.retryAfterSeconds}s and retry.`,
          },
          requestId,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please enter a valid question." }, requestId },
        { status: 400 }
      );
    }

    const { mode, documentId, question, language, history } = parsed.data;
    const disclaimer = RESPONSIBLE_AI_DISCLAIMER[language];

    if (mode === "tutor") {
      const prompt = buildTutorChatPrompt({ question, language, history });
      const answer = await generateTextWithGemini({
        systemInstruction: prompt.systemInstruction,
        userPrompt: prompt.userPrompt,
      });

      safeLogAiEvent({ requestId, route, status: 200, category: "tutor-success" });
      return NextResponse.json({
        requestId,
        mode: "tutor",
        foundInDocument: false,
        answer,
        citations: [],
        disclaimer,
      });
    }

    // Strict Document Mode
    if (!documentId) {
      return NextResponse.json(
        {
          error: {
            code: "validation/missing-document",
            message: "Please select a processed document for Document Mode.",
          },
          requestId,
        },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." }, requestId },
        { status: 503 }
      );
    }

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
        {
          error: {
            code: "documents/not-ready",
            message: "This document has not finished text extraction yet.",
          },
          requestId,
        },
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
    const retrieval = retrieveRelevantChunks(question, chunks, { topK: 6, minScore: 0.12 });

    if (!retrieval.hasSufficientEvidence) {
      safeLogAiEvent({ requestId, route, status: 200, category: "document-not-found" });
      return NextResponse.json({
        requestId,
        mode: "document",
        foundInDocument: false,
        answer: NOT_FOUND_IN_DOCUMENT_MESSAGE[language],
        citations: [],
        disclaimer,
      });
    }

    const prompt = buildDocumentChatPrompt({
      question,
      chunks: retrieval.chunks,
      language,
      history,
    });
    const answer = await generateTextWithGemini({
      systemInstruction: prompt.systemInstruction,
      userPrompt: prompt.userPrompt,
      temperature: 0.2,
    });

    const citations = retrieval.chunks.slice(0, 4).map((c) => ({
      chunkId: c.chunkId,
      pageNumber: c.pageNumber,
      excerpt: c.text.slice(0, 220) + (c.text.length > 220 ? "..." : ""),
    }));

    // Log only document label & event type — never raw question or PDF content
    await logActivityEvent({
      db,
      ownerUid: auth.uid,
      eventType: "chat_asked",
      referenceId: documentId,
      label: doc.fileName,
    });

    safeLogAiEvent({ requestId, route, status: 200, category: "document-success" });
    return NextResponse.json({
      requestId,
      mode: "document",
      foundInDocument: true,
      answer,
      citations,
      disclaimer,
    });
  } catch (error) {
    return aiRouteErrorResponse(requestId, route, error);
  }
}
