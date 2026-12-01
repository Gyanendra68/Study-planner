import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import type { StudyTask } from "@/types/study";

const createTaskSchema = z.object({
  title: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(1).max(80),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format."),
  estimatedMinutes: z.number().int().min(5).max(600),
});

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

    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? 25);
    const pageLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 25;

    const snap = await db
      .collection("studyTasks")
      .where("ownerUid", "==", auth.uid)
      .orderBy("createdAt", "desc")
      .limit(pageLimit)
      .get();

    const tasks = snap.docs.map((d) => d.data() as StudyTask);
    return NextResponse.json({ tasks });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Please enter valid task details." } },
        { status: 400 }
      );
    }

    const taskId = randomUUID();
    const task: StudyTask = {
      taskId,
      ownerUid: auth.uid,
      title: parsed.data.title,
      subject: parsed.data.subject,
      dueDate: parsed.data.dueDate,
      estimatedMinutes: parsed.data.estimatedMinutes,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    await db.collection("studyTasks").doc(taskId).set(task);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    return authErrorResponse(error);
  }
}
