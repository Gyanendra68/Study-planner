"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, HelpCircle, Sparkles, XCircle } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { LanguageCode, QuizAttempt, StudyDocument } from "@/types/study";
import type { ScoredQuizResult } from "@/lib/ai/quiz-score";

function QuizWorkspaceInner() {
  const { t, language } = useLanguage();
  const { getIdToken } = useAuth();
  const searchParams = useSearchParams();
  const page = t.pages.quiz;

  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [topic, setTopic] = useState("");
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [overrideLang, setOverrideLang] = useState<LanguageCode | null>(null);
  const quizLang = overrideLang ?? language;

  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ScoredQuizResult | null>(null);
  const [history, setHistory] = useState<QuizAttempt[]>([]);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const token = await getIdToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const [docsRes, quizRes] = await Promise.all([
          fetch("/api/documents?limit=25", { headers: { Authorization: `Bearer ${token}` } }),
          fetch("/api/ai/quiz?limit=10", { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const docsJson = await docsRes.json();
        const quizJson = await quizRes.json();
        if (active) {
          const ready = ((docsJson.documents ?? []) as StudyDocument[]).filter((d) => d.status === "ready");
          setDocs(ready);
          const urlDocId = searchParams.get("docId");
          if (urlDocId && ready.some((d) => d.documentId === urlDocId)) {
            setSelectedDocId(urlDocId);
          }
          setHistory((quizJson.attempts ?? []) as QuizAttempt[]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [getIdToken, searchParams]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selectedDocId && topic.trim().length < 2) || generating) {
      setError("Please select a processed PDF or enter a study topic.");
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    setError(null);
    setResult(null);
    setAnswers({});
    setGenerating(true);

    try {
      const res = await fetch("/api/ai/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          documentId: selectedDocId || undefined,
          topic: !selectedDocId ? topic.trim() : undefined,
          questionCount,
          difficulty,
          language: quizLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Could not generate quiz.");
      setActiveAttempt(data.attempt as QuizAttempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate quiz.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeAttempt || submitting) return;
    const token = await getIdToken();
    if (!token) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/quiz/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          attemptId: activeAttempt.attemptId,
          answers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Quiz submission failed.");

      setResult(data.result as ScoredQuizResult);
      const completed = data.attempt as QuizAttempt;
      setActiveAttempt(completed);
      setHistory((prev) => [completed, ...prev.filter((a) => a.attemptId !== completed.attemptId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quiz submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {page.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
      </div>

      {/* Generator Form */}
      {!activeAttempt ? (
        <Card>
          <CardContent className="p-5">
            <form onSubmit={handleGenerate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <label htmlFor="quiz-doc" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {page.sourceDoc}
                </label>
                <select
                  id="quiz-doc"
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">-- Custom topic --</option>
                  {docs.map((d) => (
                    <option key={d.documentId} value={d.documentId}>
                      {d.fileName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quiz-topic" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {page.customTopic}
                </label>
                <input
                  id="quiz-topic"
                  type="text"
                  disabled={Boolean(selectedDocId)}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={page.customTopicPlaceholder}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quiz-count" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {page.questionCount}
                </label>
                <select
                  id="quiz-count"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={5}>5</option>
                  <option value={8}>8</option>
                  <option value={10}>10</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quiz-diff" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {page.difficulty}
                </label>
                <select
                  id="quiz-diff"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="easy">{page.easy}</option>
                  <option value="medium">{page.medium}</option>
                  <option value="hard">{page.hard}</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={quizLang === "en" ? "primary" : "outline"}
                    onClick={() => setOverrideLang("en")}
                  >
                    English
                  </Button>
                  <Button
                    size="sm"
                    variant={quizLang === "hi" ? "primary" : "outline"}
                    onClick={() => setOverrideLang("hi")}
                  >
                    हिन्दी
                  </Button>
                </div>

                <Button type="submit" isLoading={generating}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {generating ? page.generating : page.generate}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <StateNotice
          variant="error"
          title={t.states.errorTitle}
          description={error}
          actionLabel={t.states.retry}
          onAction={() => setError(null)}
        />
      ) : null}

      {generating ? (
        <StateNotice variant="loading" title={page.generating} description={t.states.loadingBody} />
      ) : null}

      {/* Active Quiz Runner & Review */}
      {activeAttempt ? (
        <div className="space-y-4">
          {result ? (
            <Card className="border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30">
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>
                    {page.scoreLabel}: {result.score} / {result.total} ({result.percentage}%)
                  </CardTitle>
                  <CardDescription>{activeAttempt.topic}</CardDescription>
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setActiveAttempt(null);
                    setResult(null);
                    setAnswers({});
                  }}
                >
                  {page.newQuiz}
                </Button>
              </CardHeader>
            </Card>
          ) : null}

          {(result ? result.review : activeAttempt.questions).map((item, idx) => {
            const isReview = "isCorrect" in item;
            const qId = isReview ? item.questionId : item.id;
            const selected = isReview ? item.selectedIndex : answers[qId];

            return (
              <Card key={qId}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">
                      {idx + 1}. {item.prompt}
                    </CardTitle>
                    {item.pageRef ? <Badge variant="brand">Page {item.pageRef}</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {item.options.map((opt, optIdx) => {
                    const chosen = selected === optIdx;
                    const isCorrectOpt = isReview && item.correctIndex === optIdx;
                    const isWrongChosen = isReview && chosen && !item.isCorrect;

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={isReview}
                        onClick={() => setAnswers((prev) => ({ ...prev, [qId]: optIdx }))}
                        className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                          isCorrectOpt
                            ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
                            : isWrongChosen
                              ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40"
                              : chosen
                                ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
                                : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                        } ${isReview ? "cursor-default" : "cursor-pointer"}`}
                      >
                        <span>{opt}</span>
                        {isCorrectOpt ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : isWrongChosen ? (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                        ) : null}
                      </button>
                    );
                  })}

                  {isReview && item.explanation ? (
                    <p className="mt-2 rounded-xl bg-slate-100/80 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                      {item.explanation}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}

          {!result ? (
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setActiveAttempt(null)}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmitQuiz}
                isLoading={submitting}
                disabled={Object.keys(answers).length < activeAttempt.questions.length}
              >
                {submitting ? page.submitting : page.submit}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Past Quiz Attempts */}
      {!activeAttempt ? (
        loading ? (
          <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
        ) : history.length === 0 ? (
          <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{page.historyTitle}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {history.map((h) => (
                <div
                  key={h.attemptId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
                >
                  <div className="flex items-center gap-2">
                    <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span className="font-medium text-slate-800 dark:text-slate-200">{h.topic}</span>
                    <Badge variant="neutral">{h.difficulty}</Badge>
                  </div>
                  <Badge variant={h.status === "completed" ? "success" : "warning"}>
                    {h.status === "completed" ? `${h.score}/${h.total}` : "In progress"}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )
      ) : null}
    </div>
  );
}

export default function QuizPage() {
  return (
    <Suspense fallback={null}>
      <QuizWorkspaceInner />
    </Suspense>
  );
}
