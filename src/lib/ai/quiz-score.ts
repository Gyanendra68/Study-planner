import type { QuizQuestion } from "@/types/study";

export interface QuizReviewItem {
  questionId: string;
  prompt: string;
  options: [string, string, string, string];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  pageRef?: number;
}

export interface ScoredQuizResult {
  score: number;
  total: number;
  percentage: number;
  review: QuizReviewItem[];
}

export function sanitizeQuizForClient(questions: QuizQuestion[]): Array<Omit<QuizQuestion, "correctIndex" | "explanation">> {
  return questions.map(({ id, prompt, options, pageRef }) => ({
    id,
    prompt,
    options,
    ...(pageRef !== undefined ? { pageRef } : {}),
  }));
}

export function scoreQuizSubmission(
  questions: QuizQuestion[],
  answers: Record<string, number>
): ScoredQuizResult {
  let score = 0;

  const review: QuizReviewItem[] = questions.map((q) => {
    const rawChoice = answers[q.id];
    const selectedIndex =
      typeof rawChoice === "number" && Number.isInteger(rawChoice) && rawChoice >= 0 && rawChoice <= 3
        ? rawChoice
        : null;
    const correctIndex = typeof q.correctIndex === "number" ? q.correctIndex : 0;
    const isCorrect = selectedIndex !== null && selectedIndex === correctIndex;
    if (isCorrect) score += 1;

    return {
      questionId: q.id,
      prompt: q.prompt,
      options: q.options,
      selectedIndex,
      correctIndex,
      isCorrect,
      explanation: q.explanation ?? "",
      ...(q.pageRef !== undefined ? { pageRef: q.pageRef } : {}),
    };
  });

  const total = questions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

  return { score, total, percentage, review };
}
