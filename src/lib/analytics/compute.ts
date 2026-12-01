import type {
  ActivityEvent,
  FlashcardSet,
  QuizAttempt,
  StudyDocument,
  StudyTask,
} from "@/types/study";

export interface AnalyticsSummary {
  totalDocuments: number;
  readyDocuments: number;
  completedTasks: number;
  pendingTasks: number;
  completedStudyMinutes: number;
  completedQuizzes: number;
  averageQuizPercentage: number | null;
  flashcardsTotal: number;
  flashcardsKnown: number;
  flashcardsNeedsReview: number;
  quizTrend: Array<{
    attemptId: string;
    topic: string;
    score: number;
    total: number;
    percentage: number;
    date: string;
  }>;
  subjectBreakdown: Array<{
    subject: string;
    completedCount: number;
    pendingCount: number;
    completedMinutes: number;
  }>;
  recentActivity: ActivityEvent[];
}

export function computeAnalyticsSummary(input: {
  documents: StudyDocument[];
  tasks: StudyTask[];
  quizAttempts: QuizAttempt[];
  flashcardSets: FlashcardSet[];
  activityEvents: ActivityEvent[];
}): AnalyticsSummary {
  const readyDocuments = input.documents.filter((d) => d.status === "ready").length;
  const completedTaskList = input.tasks.filter((t) => t.completed);
  const pendingTaskList = input.tasks.filter((t) => !t.completed);
  const completedStudyMinutes = completedTaskList.reduce(
    (sum, t) => sum + (Number.isFinite(t.estimatedMinutes) ? t.estimatedMinutes : 0),
    0
  );

  const completedQuizList = input.quizAttempts
    .filter((q) => q.status === "completed" && q.total > 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const quizTrend = completedQuizList.map((q) => ({
    attemptId: q.attemptId,
    topic: q.topic,
    score: q.score,
    total: q.total,
    percentage: Math.round((q.score / q.total) * 100),
    date: q.submittedAt ?? q.createdAt,
  }));

  const averageQuizPercentage =
    quizTrend.length > 0
      ? Math.round(quizTrend.reduce((acc, q) => acc + q.percentage, 0) / quizTrend.length)
      : null;

  let flashcardsTotal = 0;
  let flashcardsKnown = 0;
  let flashcardsNeedsReview = 0;
  for (const deck of input.flashcardSets) {
    for (const card of deck.cards) {
      flashcardsTotal += 1;
      if (card.status === "known") flashcardsKnown += 1;
      else if (card.status === "needs_review") flashcardsNeedsReview += 1;
    }
  }

  const subjectMap = new Map<
    string,
    { completedCount: number; pendingCount: number; completedMinutes: number }
  >();
  for (const task of input.tasks) {
    const key = task.subject.trim() || "General";
    const entry = subjectMap.get(key) ?? {
      completedCount: 0,
      pendingCount: 0,
      completedMinutes: 0,
    };
    if (task.completed) {
      entry.completedCount += 1;
      entry.completedMinutes += task.estimatedMinutes;
    } else {
      entry.pendingCount += 1;
    }
    subjectMap.set(key, entry);
  }

  const subjectBreakdown = Array.from(subjectMap.entries())
    .map(([subject, stats]) => ({ subject, ...stats }))
    .sort((a, b) => b.completedMinutes - a.completedMinutes || b.pendingCount - a.pendingCount);

  return {
    totalDocuments: input.documents.length,
    readyDocuments,
    completedTasks: completedTaskList.length,
    pendingTasks: pendingTaskList.length,
    completedStudyMinutes,
    completedQuizzes: completedQuizList.length,
    averageQuizPercentage,
    flashcardsTotal,
    flashcardsKnown,
    flashcardsNeedsReview,
    quizTrend,
    subjectBreakdown,
    recentActivity: input.activityEvents.slice(0, 10),
  };
}
