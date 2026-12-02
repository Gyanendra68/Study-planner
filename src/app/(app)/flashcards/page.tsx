"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { FlashcardSet, LanguageCode, StudyDocument } from "@/types/study";

export default function FlashcardsPage() {
  const { t, language } = useLanguage();
  const { getIdToken } = useAuth();
  const page = t.pages.flashcards;

  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [sets, setSets] = useState<FlashcardSet[]>([]);
  const [activeSet, setActiveSet] = useState<FlashcardSet | null>(null);

  const [selectedDocId, setSelectedDocId] = useState("");
  const [topic, setTopic] = useState("");
  const [cardCount, setCardCount] = useState(8);
  const [overrideLang, setOverrideLang] = useState<LanguageCode | null>(null);
  const deckLang = overrideLang ?? language;

  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "needs_review">("all");

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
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
        const [docsRes, setsRes] = await Promise.all([
          fetch("/api/documents?limit=25", { headers: { Authorization: `Bearer ${token}` } }),
          fetch("/api/flashcards?limit=12", { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const docsJson = await docsRes.json();
        const setsJson = await setsRes.json();
        if (active) {
          setDocs(((docsJson.documents ?? []) as StudyDocument[]).filter((d) => d.status === "ready"));
          const loadedSets = (setsJson.sets ?? []) as FlashcardSet[];
          setSets(loadedSets);
          if (loadedSets[0]) setActiveSet(loadedSets[0]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  const visibleCards = activeSet
    ? reviewFilter === "needs_review"
      ? activeSet.cards.filter((c) => c.status === "needs_review")
      : activeSet.cards
    : [];

  const safeIndex = visibleCards.length > 0 ? Math.min(cardIndex, visibleCards.length - 1) : 0;
  const currentCard = visibleCards[safeIndex] ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentCard) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.code === "ArrowRight") {
        setFlipped(false);
        setCardIndex((i) => Math.min(i + 1, Math.max(0, visibleCards.length - 1)));
      } else if (e.code === "ArrowLeft") {
        setFlipped(false);
        setCardIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, visibleCards.length]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selectedDocId && topic.trim().length < 2) || generating) {
      setError("Please select a processed PDF or enter a topic.");
      return;
    }
    const token = await getIdToken();
    if (!token) return;

    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          documentId: selectedDocId || undefined,
          topic: !selectedDocId ? topic.trim() : undefined,
          cardCount,
          language: deckLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to generate flashcards.");
      const created = data.set as FlashcardSet;
      setSets((prev) => [created, ...prev]);
      setActiveSet(created);
      setCardIndex(0);
      setFlipped(false);
      setReviewFilter("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate flashcards.");
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkCard = async (cardId: string, status: "known" | "needs_review") => {
    if (!activeSet) return;
    const token = await getIdToken();
    if (!token) return;

    const res = await fetch(`/api/flashcards/${activeSet.setId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ cardId, status }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { set: FlashcardSet };
    setActiveSet(data.set);
    setSets((prev) => prev.map((s) => (s.setId === data.set.setId ? data.set : s)));
  };

  const handleDeleteDeck = async (setId: string) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/flashcards/${setId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSets((prev) => {
        const remaining = prev.filter((s) => s.setId !== setId);
        if (activeSet?.setId === setId) {
          setActiveSet(remaining[0] ?? null);
          setCardIndex(0);
          setFlipped(false);
        }
        return remaining;
      });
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

      {/* Generator Card */}
      <Card>
        <CardContent className="p-5">
          <form onSubmit={handleGenerate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="fc-doc" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {page.sourceDoc}
              </label>
              <select
                id="fc-doc"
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
              <label htmlFor="fc-topic" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {page.customTopic}
              </label>
              <input
                id="fc-topic"
                type="text"
                disabled={Boolean(selectedDocId)}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={page.customTopicPlaceholder}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fc-count" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {page.cardCount}
              </label>
              <select
                id="fc-count"
                value={cardCount}
                onChange={(e) => setCardCount(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={6}>6</option>
                <option value={8}>8</option>
                <option value={12}>12</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <Button
                size="sm"
                variant={deckLang === "en" ? "primary" : "outline"}
                onClick={() => setOverrideLang("en")}
              >
                EN
              </Button>
              <Button
                size="sm"
                variant={deckLang === "hi" ? "primary" : "outline"}
                onClick={() => setOverrideLang("hi")}
              >
                हिन्दी
              </Button>
              <Button type="submit" className="flex-1" isLoading={generating}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {generating ? page.generating : page.generate}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error ? (
        <StateNotice variant="error" title={t.states.errorTitle} description={error} />
      ) : null}

      {generating ? (
        <StateNotice variant="loading" title={page.generating} description={t.states.loadingBody} />
      ) : null}

      {loading ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : !activeSet ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Interactive Flip Card Stage */}
          <div className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{activeSet.title}</h2>
                <Badge variant="brand">
                  {activeSet.cards.filter((c) => c.status === "known").length}/{activeSet.cards.length} {page.markKnown}
                </Badge>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant={reviewFilter === "all" ? "primary" : "outline"}
                  onClick={() => {
                    setReviewFilter("all");
                    setCardIndex(0);
                    setFlipped(false);
                  }}
                >
                  {page.allCards}
                </Button>
                <Button
                  size="sm"
                  variant={reviewFilter === "needs_review" ? "primary" : "outline"}
                  onClick={() => {
                    setReviewFilter("needs_review");
                    setCardIndex(0);
                    setFlipped(false);
                  }}
                >
                  {page.reviewOnly}
                </Button>
              </div>
            </div>

            {!currentCard ? (
              <StateNotice
                variant="success"
                title="All caught up!"
                description="No cards marked Needs Review in this deck."
                actionLabel={page.allCards}
                onAction={() => setReviewFilter("all")}
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setFlipped((v) => !v)}
                  className="flex min-h-60 w-full flex-col items-center justify-between rounded-2xl border-2 border-indigo-200 bg-white p-6 text-center shadow-sm transition-all hover:border-indigo-400 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-indigo-900/60 dark:bg-slate-900 cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {safeIndex + 1} / {visibleCards.length}
                    </span>
                    <Badge
                      variant={
                        currentCard.status === "known"
                          ? "success"
                          : currentCard.status === "needs_review"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {flipped ? "Answer" : "Question"}
                    </Badge>
                  </div>

                  <p className="my-6 max-w-xl text-base sm:text-lg font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                    {flipped ? currentCard.answer : currentCard.question}
                  </p>

                  <span className="text-xs text-slate-400">{page.flipHint}</span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safeIndex === 0}
                      onClick={() => {
                        setFlipped(false);
                        setCardIndex((i) => Math.max(0, i - 1));
                      }}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      {page.previous}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safeIndex >= visibleCards.length - 1}
                      onClick={() => {
                        setFlipped(false);
                        setCardIndex((i) => Math.min(visibleCards.length - 1, i + 1));
                      }}
                    >
                      {page.next}
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleMarkCard(currentCard.id, "needs_review")}
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      {page.markReview}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleMarkCard(currentCard.id, "known")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {page.markKnown}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Saved Decks Sidebar */}
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">{page.savedDecks}</CardTitle>
              <CardDescription>{sets.length} decks</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {sets.map((s) => (
                <div
                  key={s.setId}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                    activeSet.setId === s.setId
                      ? "border-indigo-400 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/30"
                      : "border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSet(s);
                      setCardIndex(0);
                      setFlipped(false);
                      setReviewFilter("all");
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {s.title} ({s.cards.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteDeck(s.setId)}
                    aria-label={`Delete ${s.title}`}
                    className="rounded-md p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
