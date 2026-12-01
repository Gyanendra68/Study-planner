"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, BookOpen, Bot, Send, Sparkles, User } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { LanguageCode, StudyDocument } from "@/types/study";

interface Citation {
  chunkId: string;
  pageNumber: number | null;
  excerpt: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: "document" | "tutor";
  foundInDocument?: boolean;
  citations?: Citation[];
  disclaimer?: string;
}

function ChatWorkspaceInner() {
  const { t, language } = useLanguage();
  const { getIdToken } = useAuth();
  const searchParams = useSearchParams();
  const page = t.pages.chat;

  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [mode, setMode] = useState<"document" | "tutor">("document");
  const [overrideLang, setOverrideLang] = useState<LanguageCode | null>(null);
  const responseLang = overrideLang ?? language;
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadDocs() {
      const token = await getIdToken();
      if (!token) {
        if (active) setLoadingDocs(false);
        return;
      }
      try {
        const res = await fetch("/api/documents?limit=25", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) return;
        const readyDocs = ((data.documents ?? []) as StudyDocument[]).filter((d) => d.status === "ready");
        if (active) {
          setDocs(readyDocs);
          const urlDocId = searchParams.get("docId");
          if (urlDocId && readyDocs.some((d) => d.documentId === urlDocId)) {
            setSelectedDocId(urlDocId);
          } else if (readyDocs[0]) {
            setSelectedDocId(readyDocs[0].documentId);
          }
        }
      } finally {
        if (active) setLoadingDocs(false);
      }
    }
    void loadDocs();
    return () => {
      active = false;
    };
  }, [getIdToken, searchParams]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    if (mode === "document" && !selectedDocId) {
      setError(page.noReadyDocs);
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: trimmed,
      mode,
    };
    const nextHistory = [...messages, userMsg].slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setSending(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode,
          documentId: mode === "document" ? selectedDocId : undefined,
          question: trimmed,
          language: responseLang,
          history: nextHistory.slice(0, -1),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "AI request failed.");
      }

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: "assistant",
        content: data.answer,
        mode: data.mode,
        foundInDocument: data.foundInDocument,
        citations: data.citations ?? [],
        disclaimer: data.disclaimer,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get AI response.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {page.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
        </div>
        {messages.length > 0 ? (
          <Button variant="outline" size="sm" onClick={() => setMessages([])}>
            {page.clearChat}
          </Button>
        ) : null}
      </div>

      {/* Mode, Document & Language Controls */}
      <Card>
        <CardContent className="grid gap-4 p-4 md:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Mode</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMode("document")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                  mode === "document"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {page.documentMode}
              </button>
              <button
                type="button"
                onClick={() => setMode("tutor")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                  mode === "tutor"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {page.tutorMode}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="chat-doc-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {page.selectDoc}
            </label>
            <select
              id="chat-doc-select"
              disabled={mode === "tutor" || loadingDocs}
              value={selectedDocId}
              onChange={(e) => {
                setSelectedDocId(e.target.value);
                setMessages([]);
              }}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {docs.length === 0 ? (
                <option value="">{loadingDocs ? t.states.loadingTitle : "No processed PDFs"}</option>
              ) : (
                docs.map((d) => (
                  <option key={d.documentId} value={d.documentId}>
                    {d.fileName} ({d.pageCount} p)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.controls.languageLabel}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={responseLang === "en" ? "primary" : "outline"}
                onClick={() => setOverrideLang("en")}
              >
                English
              </Button>
              <Button
                size="sm"
                variant={responseLang === "hi" ? "primary" : "outline"}
                onClick={() => setOverrideLang("hi")}
              >
                हिन्दी
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <StateNotice
          variant="error"
          title={t.states.errorTitle}
          description={error}
          actionLabel={t.states.retry}
          onAction={() => setError(null)}
        />
      ) : null}

      {/* Conversation Thread */}
      {messages.length === 0 ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <div className="space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-2xl border p-4 sm:p-5 ${
                msg.role === "user"
                  ? "ml-auto max-w-2xl border-indigo-200 bg-indigo-50/70 dark:border-indigo-900/60 dark:bg-indigo-950/30"
                  : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {msg.role === "user" ? (
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Bot className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  )}
                  {msg.role === "user" ? "You" : t.brand.name}
                </span>

                {msg.role === "assistant" ? (
                  <Badge
                    variant={
                      msg.mode === "tutor"
                        ? "warning"
                        : msg.foundInDocument
                          ? "success"
                          : "danger"
                    }
                  >
                    {msg.mode === "tutor"
                      ? page.tutorBadge
                      : msg.foundInDocument
                        ? page.groundedBadge
                        : page.notFoundBadge}
                  </Badge>
                ) : null}
              </div>

              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {msg.content}
              </p>

              {msg.citations && msg.citations.length > 0 ? (
                <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {page.citationsTitle}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {msg.citations.map((cit) => (
                      <div
                        key={cit.chunkId}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <Badge variant="brand" className="mb-1">
                          Page {cit.pageNumber ?? "?"}
                        </Badge>
                        <p className="line-clamp-3 text-slate-600 dark:text-slate-400">{cit.excerpt}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {msg.disclaimer ? (
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {msg.disclaimer}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {sending ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description="Generating grounded response..." />
      ) : null}

      {/* Question Input */}
      <form onSubmit={handleAsk} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={mode === "document" ? page.askPlaceholder : page.askTutorPlaceholder}
          aria-label="Study question"
          className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <Button type="submit" size="lg" isLoading={sending} disabled={!question.trim()}>
          <Send className="h-4 w-4" aria-hidden="true" />
          {page.send}
        </Button>
      </form>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatWorkspaceInner />
    </Suspense>
  );
}
