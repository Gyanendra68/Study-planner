import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeAnalyticsSummary } from "@/lib/analytics/compute";
import { clearRateLimitBuckets } from "@/lib/rate-limit/limiter";

const mockVerifyIdToken = vi.fn();
const mockDeleteUser = vi.fn();
const mockGenerateStructured = vi.fn();
const mockDeleteStorageFile = vi.fn();

const stores: Record<string, Map<string, Record<string, unknown>>> = {
  users: new Map(),
  documents: new Map(),
  documentChunks: new Map(),
  studyNotes: new Map(),
  studyTasks: new Map(),
  quizAttempts: new Map(),
  flashcardSets: new Map(),
  activityEvents: new Map(),
};

function makeMockDb() {
  const getMap = (name: string) => stores[name] ?? new Map<string, Record<string, unknown>>();

  const buildQuery = (name: string, filters: Array<{ f: string; v: unknown }> = [], lim = 100) => ({
    where(f: string, _op: string, v: unknown) {
      return buildQuery(name, [...filters, { f, v }], lim);
    },
    orderBy() {
      return buildQuery(name, filters, lim);
    },
    limit(n: number) {
      return buildQuery(name, filters, n);
    },
    async get() {
      const store = getMap(name);
      const docs = Array.from(store.entries())
        .filter(([, d]) => filters.every((flt) => d[flt.f] === flt.v))
        .slice(0, lim)
        .map(([id, d]) => ({
          id,
          data: () => d,
          ref: { delete: async () => void store.delete(id) },
        }));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  });

  return {
    collection(name: string) {
      const store = getMap(name);
      return {
        ...buildQuery(name),
        doc(id: string) {
          return {
            async get() {
              const d = store.get(id);
              return { exists: Boolean(d), data: () => d };
            },
            async set(data: Record<string, unknown>) {
              store.set(id, data);
            },
            async update(patch: Record<string, unknown>) {
              store.set(id, { ...(store.get(id) ?? {}), ...patch });
            },
            async delete() {
              store.delete(id);
            },
          };
        },
      };
    },
    batch() {
      const ops: Array<() => void> = [];
      return {
        delete(ref: { delete: () => Promise<void> }) {
          ops.push(() => {
            void ref.delete();
          });
        },
        async commit() {
          for (const op of ops) op();
        },
      };
    },
  };
}

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ verifyIdToken: mockVerifyIdToken, deleteUser: mockDeleteUser }),
  getAdminDb: () => makeMockDb(),
}));

vi.mock("@/lib/ai/gemini", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/gemini")>("@/lib/ai/gemini");
  return {
    ...actual,
    generateStructuredJsonWithGemini: (...args: unknown[]) => mockGenerateStructured(...args),
  };
});

vi.mock("@/lib/storage", () => ({
  getStorageProvider: () => ({ deleteFile: mockDeleteStorageFile }),
}));

import { GET as getTasks, POST as createTask } from "@/app/api/tasks/route";
import { DELETE as deleteTask, PATCH as updateTask } from "@/app/api/tasks/[id]/route";
import { POST as createFlashcards } from "@/app/api/flashcards/route";
import { DELETE as deleteFlashcards, PATCH as updateFlashcard } from "@/app/api/flashcards/[id]/route";
import { GET as getAnalytics } from "@/app/api/analytics/route";
import { DELETE as deleteAccount } from "@/app/api/account/route";

describe("Phase 5 — Study Planner, Flashcards, Analytics & Account Deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearRateLimitBuckets();
    for (const s of Object.values(stores)) s.clear();

    mockDeleteUser.mockResolvedValue(undefined);
    mockDeleteStorageFile.mockResolvedValue(undefined);
    mockVerifyIdToken.mockImplementation(async (token: string) => {
      if (token === "token-A") return { uid: "user-A", email: "a@edu.in", email_verified: true };
      if (token === "token-B") return { uid: "user-B", email: "b@edu.in", email_verified: true };
      throw new Error("bad token");
    });
  });

  it("creates, completes, lists, isolates, and deletes study tasks", async () => {
    const createRes = await createTask(
      new Request("http://localhost:3001/api/tasks", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Solve Kinematics Problems",
          subject: "Physics",
          dueDate: "2026-12-10",
          estimatedMinutes: 60,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { task } = await createRes.json();

    // User B cannot update or delete User A's task
    const forbidden = await updateTask(
      new Request(`http://localhost:3001/api/tasks/${task.taskId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-B", "Content-Type": "application/json" },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: task.taskId }) }
    );
    expect(forbidden.status).toBe(403);

    // User A marks complete -> logs activityEvent
    const completeRes = await updateTask(
      new Request(`http://localhost:3001/api/tasks/${task.taskId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: task.taskId }) }
    );
    expect(completeRes.status).toBe(200);
    expect(stores.activityEvents.size).toBe(1);

    const listRes = await getTasks(
      new Request("http://localhost:3001/api/tasks", {
        headers: { Authorization: "Bearer token-A" },
      })
    );
    const listData = await listRes.json();
    expect(listData.tasks).toHaveLength(1);
    expect(listData.tasks[0].completed).toBe(true);

    const delRes = await deleteTask(
      new Request(`http://localhost:3001/api/tasks/${task.taskId}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer token-A" },
      }),
      { params: Promise.resolve({ id: task.taskId }) }
    );
    expect(delRes.status).toBe(200);
    expect(stores.studyTasks.size).toBe(0);
  });

  it("generates flashcards, updates Known/Needs Review status, and enforces ownership", async () => {
    mockGenerateStructured.mockResolvedValueOnce({
      title: "OS Scheduling",
      cards: [
        { question: "What is Round Robin scheduling?", answer: "Time-sliced preemptive CPU scheduling." },
        { question: "What is starvation?", answer: "Indefinite blocking of low-priority processes." },
      ],
    });

    const createRes = await createFlashcards(
      new Request("http://localhost:3001/api/flashcards", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "OS Scheduling", cardCount: 4, language: "en" }),
      })
    );
    expect(createRes.status).toBe(201);
    const { set } = await createRes.json();
    expect(set.cards).toHaveLength(2);

    const forbidden = await updateFlashcard(
      new Request(`http://localhost:3001/api/flashcards/${set.setId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-B", "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: "fc_1", status: "known" }),
      }),
      { params: Promise.resolve({ id: set.setId }) }
    );
    expect(forbidden.status).toBe(403);

    const patchRes = await updateFlashcard(
      new Request(`http://localhost:3001/api/flashcards/${set.setId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: "fc_1", status: "known" }),
      }),
      { params: Promise.resolve({ id: set.setId }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.set.cards[0].status).toBe("known");

    const delRes = await deleteFlashcards(
      new Request(`http://localhost:3001/api/flashcards/${set.setId}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer token-A" },
      }),
      { params: Promise.resolve({ id: set.setId }) }
    );
    expect(delRes.status).toBe(200);
  });

  it("computes real analytics strictly from user records without fake defaults", async () => {
    const empty = computeAnalyticsSummary({
      documents: [],
      tasks: [],
      quizAttempts: [],
      flashcardSets: [],
      activityEvents: [],
    });
    expect(empty.averageQuizPercentage).toBeNull();
    expect(empty.completedStudyMinutes).toBe(0);

    stores.studyTasks.set("t1", {
      taskId: "t1",
      ownerUid: "user-A",
      title: "Revise DBMS",
      subject: "DBMS",
      dueDate: "2026-12-05",
      estimatedMinutes: 50,
      completed: true,
      createdAt: "2026-12-01T00:00:00Z",
    });
    stores.quizAttempts.set("q1", {
      attemptId: "q1",
      ownerUid: "user-A",
      topic: "DBMS",
      difficulty: "medium",
      language: "en",
      status: "completed",
      questions: [],
      answers: {},
      score: 4,
      total: 5,
      createdAt: "2026-12-01T00:00:00Z",
    });

    const res = await getAnalytics(
      new Request("http://localhost:3001/api/analytics", {
        headers: { Authorization: "Bearer token-A" },
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.analytics.averageQuizPercentage).toBe(80);
    expect(data.analytics.completedStudyMinutes).toBe(50);
    expect(data.analytics.subjectBreakdown[0].subject).toBe("DBMS");
  });

  it("cascade-deletes all user data and Firebase Auth account on DELETE /api/account", async () => {
    stores.users.set("user-A", { uid: "user-A" });
    stores.documents.set("doc-A", { documentId: "doc-A", ownerUid: "user-A", storagePath: "user-A/doc-A.pdf" });
    stores.documents.set("doc-B", { documentId: "doc-B", ownerUid: "user-B", storagePath: "user-B/doc-B.pdf" });
    stores.studyTasks.set("task-A", { taskId: "task-A", ownerUid: "user-A" });

    const res = await deleteAccount(
      new Request("http://localhost:3001/api/account", {
        method: "DELETE",
        headers: { Authorization: "Bearer token-A" },
      })
    );
    expect(res.status).toBe(200);
    expect(mockDeleteStorageFile).toHaveBeenCalledWith("user-A/doc-A.pdf");
    expect(mockDeleteUser).toHaveBeenCalledWith("user-A");
    expect(stores.users.has("user-A")).toBe(false);
    expect(stores.documents.has("doc-A")).toBe(false);
    expect(stores.studyTasks.has("task-A")).toBe(false);
    // User B's document remains completely untouched
    expect(stores.documents.has("doc-B")).toBe(true);
  });
});
