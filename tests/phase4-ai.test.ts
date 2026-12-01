import { beforeEach, describe, expect, it, vi } from "vitest";
import { retrieveRelevantChunks, selectRepresentativeChunks } from "@/lib/ai/retrieval";
import { buildDocumentChatPrompt } from "@/lib/ai/prompts";
import { sanitizeQuizForClient, scoreQuizSubmission } from "@/lib/ai/quiz-score";
import { clearRateLimitBuckets } from "@/lib/rate-limit/limiter";
import type { DocumentChunk, QuizQuestion } from "@/types/study";

// --- Route Mocks ---
const mockVerifyIdToken = vi.fn();
const mockGenerateText = vi.fn();
const mockGenerateStructured = vi.fn();

const mockDocs = new Map<string, Record<string, unknown>>();
const mockChunks = new Map<string, Record<string, unknown>>();
const mockNotes = new Map<string, Record<string, unknown>>();
const mockQuizzes = new Map<string, Record<string, unknown>>();
const mockActivities = new Map<string, Record<string, unknown>>();

function makeMockDb() {
  const getMap = (name: string) => {
    if (name === "documents") return mockDocs;
    if (name === "documentChunks") return mockChunks;
    if (name === "studyNotes") return mockNotes;
    if (name === "quizAttempts") return mockQuizzes;
    if (name === "activityEvents") return mockActivities;
    return new Map<string, Record<string, unknown>>();
  };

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
  };
}

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ verifyIdToken: mockVerifyIdToken }),
  getAdminDb: () => makeMockDb(),
}));

vi.mock("@/lib/ai/gemini", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/gemini")>("@/lib/ai/gemini");
  return {
    ...actual,
    generateTextWithGemini: (...args: unknown[]) => mockGenerateText(...args),
    generateStructuredJsonWithGemini: (...args: unknown[]) => mockGenerateStructured(...args),
  };
});

import { AiServiceError } from "@/lib/ai/gemini";
import { POST as postChat } from "@/app/api/ai/chat/route";
import { POST as postNotes } from "@/app/api/ai/notes/route";
import { POST as postQuiz } from "@/app/api/ai/quiz/route";
import { POST as submitQuiz } from "@/app/api/quiz/submit/route";

const SAMPLE_CHUNKS: DocumentChunk[] = [
  {
    chunkId: "c1",
    documentId: "doc-1",
    ownerUid: "user-A",
    pageNumber: 2,
    chunkIndex: 0,
    text: "Mitochondria are double-membrane organelles that generate ATP via oxidative phosphorylation.",
    charCount: 91,
    createdAt: "2026-12-01T00:00:00Z",
  },
  {
    chunkId: "c2",
    documentId: "doc-1",
    ownerUid: "user-A",
    pageNumber: 5,
    chunkIndex: 1,
    text: "Chloroplasts carry out photosynthesis in plant cells using chlorophyll pigments.",
    charCount: 80,
    createdAt: "2026-12-01T00:00:00Z",
  },
];

describe("Phase 4 — AI Document Chat, Notes & Quiz Generator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearRateLimitBuckets();
    mockDocs.clear();
    mockChunks.clear();
    mockNotes.clear();
    mockQuizzes.clear();
    mockActivities.clear();

    mockDocs.set("doc-1", {
      documentId: "doc-1",
      ownerUid: "user-A",
      fileName: "CellBiology.pdf",
      status: "ready",
      pageCount: 6,
      chunkCount: 2,
    });
    for (const c of SAMPLE_CHUNKS) mockChunks.set(c.chunkId, { ...c });

    mockVerifyIdToken.mockImplementation(async (token: string) => {
      if (token === "token-A") return { uid: "user-A", email: "a@edu.in", email_verified: true };
      if (token === "token-B") return { uid: "user-B", email: "b@edu.in", email_verified: true };
      throw new Error("bad token");
    });
  });

  it("retrieves relevant chunks and detects missing evidence", () => {
    const found = retrieveRelevantChunks("How do mitochondria produce ATP?", SAMPLE_CHUNKS);
    expect(found.hasSufficientEvidence).toBe(true);
    expect(found.chunks[0].pageNumber).toBe(2);

    const missing = retrieveRelevantChunks("Explain quantum chromodynamics quarks", SAMPLE_CHUNKS);
    expect(missing.hasSufficientEvidence).toBe(false);
    expect(missing.chunks).toHaveLength(0);
  });

  it("bounds representative chunks and hardens prompt against document injection", () => {
    const manyChunks: DocumentChunk[] = Array.from({ length: 40 }, (_, i) => ({
      ...SAMPLE_CHUNKS[0],
      chunkId: `c_${i}`,
      chunkIndex: i,
      text: "A".repeat(800),
    }));
    const selected = selectRepresentativeChunks(manyChunks, 4000);
    const totalLen = selected.reduce((acc, c) => acc + c.text.length, 0);
    expect(totalLen).toBeLessThanOrEqual(4000);

    const prompt = buildDocumentChatPrompt({
      question: "What do mitochondria make?",
      chunks: SAMPLE_CHUNKS,
      language: "en",
    });
    expect(prompt.systemInstruction).toContain("untrusted study text");
    expect(prompt.userPrompt).toContain("<DOCUMENT_CONTEXT>");
  });

  it("returns explicit not-found response in Document Mode when context is absent", async () => {
    const res = await postChat(
      new Request("http://localhost:3001/api/ai/chat", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "document",
          documentId: "doc-1",
          question: "What is the capital of France?",
          language: "en",
        }),
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.foundInDocument).toBe(false);
    expect(data.citations).toEqual([]);
    expect(data.answer).toMatch(/could not find/i);
    expect(mockGenerateText).not.toHaveBeenCalled();
  });

  it("returns grounded answer + page citations and logs no raw prompt text", async () => {
    mockGenerateText.mockResolvedValueOnce("Mitochondria generate ATP via oxidative phosphorylation [Page 2].");

    const res = await postChat(
      new Request("http://localhost:3001/api/ai/chat", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "document",
          documentId: "doc-1",
          question: "How do mitochondria generate ATP?",
          language: "en",
        }),
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.foundInDocument).toBe(true);
    expect(data.citations[0].pageNumber).toBe(2);

    const logged = Array.from(mockActivities.values())[0];
    expect(logged.label).toBe("CellBiology.pdf");
    expect(JSON.stringify(logged)).not.toContain("mitochondria generate ATP");
  });

  it("enforces User A vs User B isolation and handles AI rate-limit, timeout, and malformed errors", async () => {
    const forbidden = await postChat(
      new Request("http://localhost:3001/api/ai/chat", {
        method: "POST",
        headers: { Authorization: "Bearer token-B", "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "document",
          documentId: "doc-1",
          question: "What is ATP?",
          language: "en",
        }),
      })
    );
    expect(forbidden.status).toBe(403);

    mockGenerateText.mockRejectedValueOnce(new AiServiceError("ai/rate-limited", "Rate limit", 429));
    const rateRes = await postChat(
      new Request("http://localhost:3001/api/ai/chat", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "tutor", question: "Explain osmosis", language: "en" }),
      })
    );
    expect(rateRes.status).toBe(429);

    mockGenerateText.mockRejectedValueOnce(new AiServiceError("ai/timeout", "Timeout", 504));
    const timeoutRes = await postChat(
      new Request("http://localhost:3001/api/ai/chat", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "tutor", question: "Explain osmosis", language: "en" }),
      })
    );
    expect(timeoutRes.status).toBe(504);

    mockGenerateStructured.mockRejectedValueOnce(new AiServiceError("ai/malformed-output", "Malformed", 502));
    const notesErrRes = await postNotes(
      new Request("http://localhost:3001/api/ai/notes", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: "doc-1", language: "en" }),
      })
    );
    expect(notesErrRes.status).toBe(502);
  });

  it("generates structured notes and deterministic quizzes scored on server", async () => {
    mockGenerateStructured.mockResolvedValueOnce({
      summary: "Cell organelles produce energy via ATP synthesis and photosynthesis.",
      keyConcepts: [{ term: "ATP", definition: "Cellular energy currency." }],
      revisionBullets: ["Mitochondria synthesize ATP."],
      sourcePages: [2, 5],
    });

    const notesRes = await postNotes(
      new Request("http://localhost:3001/api/ai/notes", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: "doc-1", language: "en" }),
      })
    );
    expect(notesRes.status).toBe(201);
    expect(mockNotes.size).toBe(1);

    mockGenerateStructured.mockResolvedValueOnce({
      questions: [
        {
          prompt: "Which organelle produces ATP?",
          options: ["Ribosome", "Mitochondria", "Golgi", "Lysosome"],
          correctIndex: 1,
          explanation: "Mitochondria generate ATP.",
          pageRef: 2,
        },
        {
          prompt: "Which pigment enables photosynthesis?",
          options: ["Chlorophyll", "Melanin", "Hemoglobin", "Keratin"],
          correctIndex: 0,
          explanation: "Chloroplasts use chlorophyll.",
          pageRef: 5,
        },
        {
          prompt: "How many membranes do mitochondria have?",
          options: ["Zero", "One", "Two", "Four"],
          correctIndex: 2,
          explanation: "Double-membrane organelle.",
          pageRef: 2,
        },
      ],
    });

    const quizRes = await postQuiz(
      new Request("http://localhost:3001/api/ai/quiz", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: "doc-1", questionCount: 3, difficulty: "easy", language: "en" }),
      })
    );
    expect(quizRes.status).toBe(201);
    const quizData = await quizRes.json();

    // Ensure answers are stripped from client payload before submission
    expect(quizData.attempt.questions[0].correctIndex).toBeUndefined();

    const submitRes = await submitQuiz(
      new Request("http://localhost:3001/api/quiz/submit", {
        method: "POST",
        headers: { Authorization: "Bearer token-A", "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: quizData.attempt.attemptId,
          answers: { q_1: 1, q_2: 0, q_3: 0 }, // 2 correct, 1 wrong
        }),
      })
    );
    expect(submitRes.status).toBe(200);
    const submitData = await submitRes.json();
    expect(submitData.result.score).toBe(2);
    expect(submitData.result.total).toBe(3);
    expect(submitData.result.percentage).toBe(67);
  });

  it("validates pure quiz-score helper directly", () => {
    const qs: QuizQuestion[] = [
      { id: "q1", prompt: "P1", options: ["A", "B", "C", "D"], correctIndex: 2, explanation: "E1" },
      { id: "q2", prompt: "P2", options: ["A", "B", "C", "D"], correctIndex: 0, explanation: "E2" },
    ];
    expect(sanitizeQuizForClient(qs)[0]).not.toHaveProperty("correctIndex");
    const res = scoreQuizSubmission(qs, { q1: 2 });
    expect(res.score).toBe(1);
    expect(res.total).toBe(2);
    expect(res.percentage).toBe(50);
  });
});
