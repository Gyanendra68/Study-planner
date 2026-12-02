"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  FileText,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { StudyDocument } from "@/types/study";

const MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentsPage() {
  const { t } = useLanguage();
  const { getIdToken } = useAuth();
  const page = t.pages.documents;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [search, setSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const fetchDocuments = useCallback(
    async (cursor?: string | null) => {
      const token = await getIdToken();
      if (!token) return;

      if (cursor) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const qs = new URLSearchParams({ limit: "10" });
        if (cursor) qs.set("cursor", cursor);
        const res = await fetch(`/api/documents?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message ?? "Failed to load documents.");
        }
        setDocuments((prev) => (cursor ? [...prev, ...data.documents] : data.documents));
        setNextCursor(data.nextCursor ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load documents.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [getIdToken]
  );

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      const token = await getIdToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetch("/api/documents?limit=10", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message ?? "Failed to load documents.");
        }
        if (active) {
          setDocuments(data.documents ?? []);
          setNextCursor(data.nextCursor ?? null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load documents.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  const handleUploadFile = async (file: File) => {
    setError(null);
    setSuccessMsg(null);

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only .pdf files are supported.");
      return;
    }
    if (file.size <= 0) {
      setError("The selected PDF file is empty.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("PDF exceeds the 10 MB maximum file size limit.");
      return;
    }

    const token = await getIdToken();
    if (!token) {
      setError("Please sign in again.");
      return;
    }

    try {
      setUploadStage(page.uploadingStep);
      const ticketRes = await fetch("/api/documents/upload-ticket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || "application/pdf",
          sizeBytes: file.size,
        }),
      });
      const ticketData = await ticketRes.json();
      if (!ticketRes.ok) {
        throw new Error(ticketData?.error?.message ?? "Could not start upload.");
      }

      const { document, ticket } = ticketData as {
        document: StudyDocument;
        ticket: {
          provider: string;
          storagePath: string;
          uploadUrl: string;
          method: "PUT" | "VERCEL_BLOB_CLIENT";
          clientToken?: string;
        };
      };

      if (ticket.method === "VERCEL_BLOB_CLIENT" && ticket.clientToken) {
        const { put } = await import("@vercel/blob/client");
        await put(ticket.storagePath, file, {
          access: "private",
          token: ticket.clientToken,
          contentType: "application/pdf",
          multipart: file.size > 4 * 1024 * 1024,
        });
      } else {
        const uploadRes = await fetch(ticket.uploadUrl, {
          method: ticket.method,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/pdf",
          },
          body: file,
        });
        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(uploadJson?.error?.message ?? "Upload transfer failed.");
        }
      }

      setUploadStage(page.extractingStep);
      const processRes = await fetch(`/api/documents/${document.documentId}/process`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const processJson = await processRes.json();
      if (!processRes.ok) {
        await fetchDocuments();
        throw new Error(processJson?.error?.message ?? "PDF text extraction failed.");
      }

      setSuccessMsg(page.uploadSuccess);
      await fetchDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadStage(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRename = async (docId: string) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    const token = await getIdToken();
    if (!token) return;

    setBusyDocId(docId);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fileName: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Rename failed.");
      setDocuments((prev) => prev.map((d) => (d.documentId === docId ? data.document : d)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed.");
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (docId: string) => {
    const token = await getIdToken();
    if (!token) return;

    setBusyDocId(docId);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Delete failed.");
      setDocuments((prev) => prev.filter((d) => d.documentId !== docId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyDocId(null);
    }
  };

  const filteredDocs = documents.filter((d) =>
    d.fileName.toLowerCase().includes(search.trim().toLowerCase())
  );

  const statusVariant = (status: StudyDocument["status"]) => {
    if (status === "ready") return "success";
    if (status === "failed") return "danger";
    return "warning";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {page.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
        </div>
        <Button
          onClick={() => fileInputRef.current?.click()}
          disabled={Boolean(uploadStage)}
          isLoading={Boolean(uploadStage)}
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          {page.uploadButton}
        </Button>
      </div>

      {/* Upload Dropzone */}
      <Card
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleUploadFile(dropped);
        }}
        className={`border-2 border-dashed transition-colors ${
          dragActive
            ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20"
            : "border-slate-300 dark:border-slate-700"
        }`}
      >
        <CardContent className="flex flex-col items-center justify-center gap-3 py-8 text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            aria-label={page.uploadButton}
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void handleUploadFile(selected);
            }}
          />
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {uploadStage ?? page.dropHint}
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              {page.privacyHint}
            </p>
          </div>
          {!uploadStage ? (
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
              {page.uploadButton}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {successMsg ? (
        <StateNotice variant="success" title="Done" description={successMsg} />
      ) : null}

      {error ? (
        <StateNotice
          variant="error"
          title={t.states.errorTitle}
          description={error}
          actionLabel={t.states.retry}
          onAction={() => void fetchDocuments()}
        />
      ) : null}

      {/* Search Bar */}
      {documents.length > 0 ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={page.searchPlaceholder}
            aria-label={page.searchPlaceholder}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      ) : null}

      {/* Document List */}
      {loading ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : filteredDocs.length === 0 && !error ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => (
            <Card key={doc.documentId}>
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4.5 w-4.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    {editingId === doc.documentId ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label="New file name"
                          className="h-8 rounded-lg border border-indigo-400 bg-white px-2.5 text-sm dark:bg-slate-950"
                        />
                        <Button
                          size="sm"
                          onClick={() => void handleRename(doc.documentId)}
                          isLoading={busyDocId === doc.documentId}
                          aria-label="Save name"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <h3 className="truncate text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                        {doc.fileName}
                      </h3>
                    )}
                    <Badge variant={statusVariant(doc.status)}>{doc.status}</Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>{formatBytes(doc.sizeBytes)}</span>
                    {doc.pageCount > 0 ? (
                      <span>
                        {doc.pageCount} {page.pagesLabel}
                      </span>
                    ) : null}
                    {doc.chunkCount > 0 ? (
                      <span>
                        {doc.chunkCount} {page.chunksLabel}
                      </span>
                    ) : null}
                    <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                  </div>

                  {doc.errorMessage ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{doc.errorMessage}</p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {doc.status === "ready" ? (
                    <>
                      <Link
                        href={`/chat?docId=${doc.documentId}`}
                        className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                      >
                        {page.openInChat}
                      </Link>
                      <Link
                        href={`/notes?docId=${doc.documentId}`}
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {page.openInNotes}
                      </Link>
                      <Link
                        href={`/quiz?docId=${doc.documentId}`}
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {page.openInQuiz}
                      </Link>
                    </>
                  ) : null}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingId(doc.documentId);
                      setEditName(doc.fileName);
                    }}
                    aria-label={`${page.rename} ${doc.fileName}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>

                  {confirmDeleteId === doc.documentId ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="danger"
                        isLoading={busyDocId === doc.documentId}
                        onClick={() => void handleDelete(doc.documentId)}
                      >
                        {page.delete}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(doc.documentId)}
                      aria-label={`${page.delete} ${doc.fileName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}

          {nextCursor ? (
            <div className="flex justify-center pt-2">
              <Button
                variant="outline"
                onClick={() => void fetchDocuments(nextCursor)}
                isLoading={loadingMore}
              >
                {page.loadMore}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
