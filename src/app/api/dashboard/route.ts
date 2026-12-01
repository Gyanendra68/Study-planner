import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import type { ActivityEvent, StudyDocument, StudyTask } from "@/types/study";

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

    const [docsSnap, tasksSnap, notesSnap, quizSnap, activitySnap] = await Promise.all([
      db
        .collection("documents")
        .where("ownerUid", "==", auth.uid)
        .orderBy("createdAt", "desc")
        .limit(5)
        .get(),
      db
        .collection("studyTasks")
        .where("ownerUid", "==", auth.uid)
        .where("completed", "==", false)
        .orderBy("dueDate", "asc")
        .limit(5)
        .get(),
      db.collection("studyNotes").where("ownerUid", "==", auth.uid).limit(1).get(),
      db.collection("quizAttempts").where("ownerUid", "==", auth.uid).limit(1).get(),
      db
        .collection("activityEvents")
        .where("ownerUid", "==", auth.uid)
        .orderBy("createdAt", "desc")
        .limit(6)
        .get(),
    ]);

    const recentDocuments = docsSnap.docs.map((d) => d.data() as StudyDocument);
    const upcomingTasks = tasksSnap.docs.map((d) => d.data() as StudyTask);
    const recentActivity = activitySnap.docs.map((d) => d.data() as ActivityEvent);

    return NextResponse.json({
      recentDocuments,
      upcomingTasks,
      recentActivity,
      onboarding: {
        hasReadyDoc: recentDocuments.some((d) => d.status === "ready"),
        hasNotes: !notesSnap.empty,
        hasQuizOrTask: !quizSnap.empty || upcomingTasks.length > 0,
      },
    });
  } catch (error) {
    return authErrorResponse(error);
  }
}
