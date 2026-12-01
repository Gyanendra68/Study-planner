import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import { computeAnalyticsSummary } from "@/lib/analytics/compute";
import type {
  ActivityEvent,
  FlashcardSet,
  QuizAttempt,
  StudyDocument,
  StudyTask,
} from "@/types/study";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const [docsSnap, tasksSnap, quizSnap, flashSnap, actSnap] = await Promise.all([
      db.collection("documents").where("ownerUid", "==", auth.uid).limit(50).get(),
      db.collection("studyTasks").where("ownerUid", "==", auth.uid).limit(100).get(),
      db.collection("quizAttempts").where("ownerUid", "==", auth.uid).limit(50).get(),
      db.collection("flashcardSets").where("ownerUid", "==", auth.uid).limit(50).get(),
      db
        .collection("activityEvents")
        .where("ownerUid", "==", auth.uid)
        .orderBy("createdAt", "desc")
        .limit(10)
        .get(),
    ]);

    const summary = computeAnalyticsSummary({
      documents: docsSnap.docs.map((d) => d.data() as StudyDocument),
      tasks: tasksSnap.docs.map((d) => d.data() as StudyTask),
      quizAttempts: quizSnap.docs.map((d) => d.data() as QuizAttempt),
      flashcardSets: flashSnap.docs.map((d) => d.data() as FlashcardSet),
      activityEvents: actSnap.docs.map((d) => d.data() as ActivityEvent),
    });

    return NextResponse.json({ analytics: summary });
  } catch (error) {
    return authErrorResponse(error);
  }
}
