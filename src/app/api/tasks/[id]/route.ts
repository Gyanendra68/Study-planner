import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertOwnership, authErrorResponse, requireAuth } from "@/lib/auth/server";
import { logActivityEvent } from "@/lib/firebase/activity";
import type { StudyTask } from "@/types/study";

const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    subject: z.string().trim().min(1).max(80).optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    estimatedMinutes: z.number().int().min(5).max(600).optional(),
    completed: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one update field is required.",
  });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid task update payload." } },
        { status: 400 }
      );
    }

    const ref = db.collection("studyTasks").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "tasks/not-found", message: "Study task not found." } },
        { status: 404 }
      );
    }

    const existing = snap.data() as StudyTask;
    assertOwnership(existing.ownerUid, auth.uid);

    const patch: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.completed === true && !existing.completed) {
      patch.completedAt = new Date().toISOString();
    } else if (parsed.data.completed === false) {
      patch.completedAt = null;
    }

    await ref.update(patch);
    const updated: StudyTask = { ...existing, ...parsed.data };

    if (parsed.data.completed === true && !existing.completed) {
      await logActivityEvent({
        db,
        ownerUid: auth.uid,
        eventType: "task_completed",
        referenceId: id,
        label: updated.title,
        metadata: { minutes: updated.estimatedMinutes },
      });
    }

    return NextResponse.json({ task: updated });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const ref = db.collection("studyTasks").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: { code: "tasks/not-found", message: "Study task not found." } },
        { status: 404 }
      );
    }

    const existing = snap.data() as StudyTask;
    assertOwnership(existing.ownerUid, auth.uid);
    await ref.delete();

    return NextResponse.json({ deleted: true, taskId: id });
  } catch (error) {
    return authErrorResponse(error);
  }
}
