"use client";

import React, { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { StateNotice } from "@/components/ui/state-notice";
import { useLanguage } from "@/components/providers/language-provider";

type PreviewState = "empty" | "loading" | "error";

export interface ModuleShellProps {
  title: string;
  subtitle: string;
  phaseBadge: string;
  emptyDescription: string;
  children?: React.ReactNode;
}

export function ModuleShell({
  title,
  subtitle,
  phaseBadge,
  emptyDescription,
  children,
}: ModuleShellProps) {
  const { t } = useLanguage();
  const [previewState, setPreviewState] = useState<PreviewState>("empty");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {title}
            </h1>
            <Badge variant="brand">{phaseBadge}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
        </div>

        {/* Interactive State Previewer so Empty / Loading / Error states are verifiable in Phase 1 */}
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs dark:border-slate-800 dark:bg-slate-900">
          {(["empty", "loading", "error"] as const).map((state) => (
            <button
              key={state}
              type="button"
              onClick={() => setPreviewState(state)}
              className={`rounded-lg px-2.5 py-1 font-medium capitalize transition-colors cursor-pointer ${
                previewState === state
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {state}
            </button>
          ))}
        </div>
      </div>

      {children}

      {previewState === "loading" ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : previewState === "error" ? (
        <StateNotice
          variant="error"
          title={t.states.errorTitle}
          description={t.states.phaseNotice}
          actionLabel={t.states.retry}
          onAction={() => setPreviewState("empty")}
        />
      ) : (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={emptyDescription} />
      )}
    </div>
  );
}
