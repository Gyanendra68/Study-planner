import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { selectRepresentativeChunks } from "@/lib/ai/retrieval";
import { RESPONSIBLE_AI_DISCLAIMER, buildQuizPrompt } from "@/lib/ai/prompts";
import { generatedQuizSchema } from "@/lib/ai/schemas";
import { sanitizeQuizForClient } from "@/lib/ai/quiz-score";
import { generateStructuredJsonWithGemini } from "@/lib/ai/gemini";
import { aiRouteErrorResponse, safeLogAiEvent } from "@/lib/ai/http";
import type { DocumentChunk, QuizAttempt, QuizQuestion, StudyDocument } from "@/types/study";

const createQuizSchema = z
  .object({
    documentId: z.string().trim().min(1).optional(),
    topic: z.string().trim().min(2).max(120).optional(),
    questionCount: z.number().int().min(3).max(15).default(5),
    difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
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
    const rawLimit = Number(searchParams.get("limit") ?? 10);
    const pageLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 25) : 10;

    const snap = await db
      .collection("quizAttempts")
      .where("ownerUid", "==", auth.uid)
      .orderBy("createdAt", "desc")
      .limit(pageLimit)
      .get();

    const attempts = snap.docs.map((d) => {
      const attempt = d.data() as QuizAttempt;
      if (attempt.status === "in_progress") {
        return {
          ...attempt,
          questions: sanitizeQuizForClient(attempt.questions),
        };
      }
      return attempt;
    });

    return NextResponse.json({ attempts });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/ai/quiz", error);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  const route = "/api/ai/quiz";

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
    const parsed = createQuizSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please select a document or enter a topic." }, requestId },
        { status: 400 }
      );
    }

    const { documentId, topic, questionCount, difficulty, language } = parsed.data;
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

    const prompt = buildQuizPrompt({
      topicOrDocName: resolvedTopic,
      chunks,
      questionCount,
      difficulty,
      language,
    });

    const generated = await generateStructuredJsonWithGemini({
      systemInstruction: prompt.systemInstruction,
      userPrompt: prompt.userPrompt,
      schema: generatedQuizSchema,
    });

    const questions: QuizQuestion[] = generated.questions.slice(0, questionCount).map((q, idx) => ({
      id: `q_${idx + 1}`,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      ...(typeof q.pageRef === "number" ? { pageRef: q.pageRef } : {}),
    }));

    const attemptId = randomUUID();
    const attempt: QuizAttempt = {
      attemptId,
      ownerUid: auth.uid,
      documentId: documentId ?? null,
      topic: resolvedTopic,
      difficulty,
      language,
      status: "in_progress",
      questions,
      answers: {},
      score: 0,
      total: questions.length,
      createdAt: new Date().toISOString(),
      submittedAt: null,
    };

    await db.collection("quizAttempts").doc(attemptId).set(attempt);

    safeLogAiEvent({ requestId, route, status: 201, category: "quiz-created" });
    return NextResponse.json(
      {
        attempt: {
          ...attempt,
          questions: sanitizeQuizForClient(questions),
        },
        disclaimer: RESPONSIBLE_AI_DISCLAIMER[language],
        requestId,
      },
      { status: 201 }
    );
  } catch (error) {
    return aiRouteErrorResponse(requestId, route, error);
  }
}
