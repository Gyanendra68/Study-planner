import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, requireAuth } from "@/lib/auth/server";
import { logActivityEvent } from "@/lib/firebase/activity";
import { scoreQuizSubmission } from "@/lib/ai/quiz-score";
import { aiRouteErrorResponse } from "@/lib/ai/http";
import type { QuizAttempt } from "@/types/study";

const submitSchema = z.object({
  attemptId: z.string().trim().min(1),
  answers: z.record(z.string(), z.number().int().min(0).max(3)),
});

export async function POST(request: Request) {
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

    const body = await request.json().catch(() => null);
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid quiz submission." }, requestId },
        { status: 400 }
      );
    }

    const { attemptId, answers } = parsed.data;
    const ref = db.collection("quizAttempts").doc(attemptId);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "quiz/not-found", message: "Quiz attempt not found." }, requestId },
        { status: 404 }
      );
    }

    const attempt = snap.data() as QuizAttempt;
    assertOwnership(attempt.ownerUid, auth.uid);

    if (attempt.status === "completed") {
      const existingResult = scoreQuizSubmission(attempt.questions, attempt.answers);
      return NextResponse.json({ attempt, result: existingResult });
    }

    // Score strictly in server application logic (never AI)
    const result = scoreQuizSubmission(attempt.questions, answers);
    const submittedAt = new Date().toISOString();

    await ref.update({
      status: "completed",
      answers,
      score: result.score,
      total: result.total,
      submittedAt,
    });

    await logActivityEvent({
      db,
      ownerUid: auth.uid,
      eventType: "quiz_completed",
      referenceId: attemptId,
      label: attempt.topic,
      metadata: { score: result.score, total: result.total },
    });

    const updatedAttempt: QuizAttempt = {
      ...attempt,
      status: "completed",
      answers,
      score: result.score,
      total: result.total,
      submittedAt,
    };

    return NextResponse.json({ attempt: updatedAttempt, result });
  } catch (error) {
    return aiRouteErrorResponse(requestId, "/api/quiz/submit", error);
  }
}
