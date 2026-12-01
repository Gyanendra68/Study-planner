"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Copy, NotebookPen, Sparkles, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { LanguageCode, StudyDocument, StudyNote } from "@/types/study";

function NotesWorkspaceInner() {
  const { t, language } = useLanguage();
  const { getIdToken } = useAuth();
  const searchParams = useSearchParams();
  const page = t.pages.notes;

  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [overrideLang, setOverrideLang] = useState<LanguageCode | null>(null);
  const noteLang = overrideLang ?? language;
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [activeNote, setActiveNote] = useState<StudyNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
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
        const [docsRes, notesRes] = await Promise.all([
          fetch("/api/documents?limit=25", { headers: { Authorization: `Bearer ${token}` } }),
          fetch("/api/ai/notes?limit=15", { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const docsJson = await docsRes.json();
        const notesJson = await notesRes.json();
        if (active) {
          const ready = ((docsJson.documents ?? []) as StudyDocument[]).filter((d) => d.status === "ready");
          setDocs(ready);
          const urlDocId = searchParams.get("docId");
          if (urlDocId && ready.some((d) => d.documentId === urlDocId)) {
            setSelectedDocId(urlDocId);
          } else if (ready[0]) {
            setSelectedDocId(ready[0].documentId);
          }
          const loadedNotes = (notesJson.notes ?? []) as StudyNote[];
          setNotes(loadedNotes);
          if (loadedNotes[0]) setActiveNote(loadedNotes[0]);
        }
      } catch {
        if (active) setError("Could not load notes.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [getIdToken, searchParams]);

  const handleGenerate = async () => {
    if (!selectedDocId || generating) return;
    const token = await getIdToken();
    if (!token) return;

    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/ai/notes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ documentId: selectedDocId, language: noteLang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to generate notes.");
      const created = data.note as StudyNote;
      setNotes((prev) => [created, ...prev]);
      setActiveNote(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate notes.");
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/ai/notes/${noteId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setNotes((prev) => {
        const remaining = prev.filter((n) => n.noteId !== noteId);
        if (activeNote?.noteId === noteId) {
          setActiveNote(remaining[0] ?? null);
        }
        return remaining;
      });
    }
  };

  const handleCopy = async (note: StudyNote) => {
    const md = [
      `# ${note.documentName}`,
      `## ${page.summaryTitle}\n${note.summary}`,
      `## ${page.conceptsTitle}\n${note.keyConcepts.map((c) => `- **${c.term}:** ${c.definition}`).join("\n")}`,
      `## ${page.bulletsTitle}\n${note.revisionBullets.map((b) => `- ${b}`).join("\n")}`,
    ].join("\n\n");
    await navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {page.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
      </div>

      {/* Controls */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="notes-doc" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {page.selectDoc}
            </label>
            <select
              id="notes-doc"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {docs.length === 0 ? (
                <option value="">No processed PDFs</option>
              ) : (
                docs.map((d) => (
                  <option key={d.documentId} value={d.documentId}>
                    {d.fileName}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={noteLang === "en" ? "primary" : "outline"}
              onClick={() => setOverrideLang("en")}
            >
              EN
            </Button>
            <Button
              size="sm"
              variant={noteLang === "hi" ? "primary" : "outline"}
              onClick={() => setOverrideLang("hi")}
            >
              हिन्दी
            </Button>
          </div>

          <Button onClick={handleGenerate} isLoading={generating} disabled={!selectedDocId}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {generating ? page.generating : page.generate}
          </Button>
        </CardContent>
      </Card>

      {error ? (
        <StateNotice
          variant="error"
          title={t.states.errorTitle}
          description={error}
          actionLabel={t.states.retry}
          onAction={handleGenerate}
        />
      ) : null}

      {generating ? (
        <StateNotice variant="loading" title={page.generating} description={t.states.loadingBody} />
      ) : null}

      {loading ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : !activeNote ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Active Note Reader */}
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>{activeNote.documentName}</CardTitle>
                  <CardDescription className="mt-1 flex flex-wrap gap-2">
                    <Badge variant="brand">{activeNote.language.toUpperCase()}</Badge>
                    {activeNote.sourcePages.length > 0 ? (
                      <Badge variant="neutral">Pages: {activeNote.sourcePages.join(", ")}</Badge>
                    ) : null}
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => void handleCopy(activeNote)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copied ? page.copied : page.copy}
                </Button>
              </CardHeader>
              <CardContent className="space-y-6">
                <section>
                  <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {page.summaryTitle}
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {activeNote.summary}
                  </p>
                </section>

                <section>
                  <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {page.conceptsTitle}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {activeNote.keyConcepts.map((concept) => (
                      <div
                        key={concept.term}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{concept.term}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {concept.definition}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {page.bulletsTitle}
                  </h2>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-200">
                    {activeNote.revisionBullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </section>
              </CardContent>
            </Card>
          </div>

          {/* Saved Notes History */}
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">{page.savedTitle}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.noteId}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs transition-colors ${
                    activeNote.noteId === n.noteId
                      ? "border-indigo-400 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/30"
                      : "border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveNote(n)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <NotebookPen className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {n.documentName} ({n.language.toUpperCase()})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(n.noteId)}
                    aria-label="Delete note"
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

export default function NotesPage() {
  return (
    <Suspense fallback={null}>
      <NotesWorkspaceInner />
    </Suspense>
  );
}
