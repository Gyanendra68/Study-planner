"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck2,
  CheckCircle2,
  CircleDashed,
  FileText,
  HelpCircle,
  MessageSquareText,
  NotebookPen,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StateNotice } from "@/components/ui/state-notice";
import type { ActivityEvent, StudyDocument, StudyTask } from "@/types/study";

export default function DashboardPage() {
  const { t } = useLanguage();
  const { user, profile, getIdToken } = useAuth();
  const dash = t.pages.dashboard;
  const studentName = profile?.displayName ?? user?.displayName ?? "Student";

  const [recentDocs, setRecentDocs] = useState<StudyDocument[]>([]);
  const [upcomingTasks, setUpcomingTasks] = useState<StudyTask[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityEvent[]>([]);
  const [onboarding, setOnboarding] = useState({
    hasReadyDoc: false,
    hasNotes: false,
    hasQuizOrTask: false,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const token = await getIdToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetch("/api/dashboard", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          recentDocuments?: StudyDocument[];
          upcomingTasks?: StudyTask[];
          recentActivity?: ActivityEvent[];
          onboarding?: { hasReadyDoc: boolean; hasNotes: boolean; hasQuizOrTask: boolean };
        };
        if (active) {
          setRecentDocs(data.recentDocuments ?? []);
          setUpcomingTasks(data.upcomingTasks ?? []);
          setRecentActivity(data.recentActivity ?? []);
          if (data.onboarding) setOnboarding(data.onboarding);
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

  const quickActions = [
    { href: "/documents", label: t.nav.documents, icon: FileText },
    { href: "/chat", label: t.nav.chat, icon: MessageSquareText },
    { href: "/notes", label: t.nav.notes, icon: NotebookPen },
    { href: "/quiz", label: t.nav.quiz, icon: HelpCircle },
    { href: "/planner", label: t.nav.planner, icon: CalendarCheck2 },
  ];

  const stepDone = [true, onboarding.hasReadyDoc, onboarding.hasNotes, onboarding.hasQuizOrTask];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {dash.title} — {studentName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{dash.subtitle}</p>
        </div>
        <Badge variant="brand">{user?.email ?? t.states.phaseLabel}</Badge>
      </div>

      {/* Onboarding Checklist */}
      <Card>
        <CardHeader>
          <CardTitle>{dash.onboardingTitle}</CardTitle>
          <CardDescription>{t.auth.phaseBannerBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5">
            {dash.onboardingSteps.map((step, index) => (
              <li
                key={step}
                className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-950/50"
              >
                {stepDone[index] ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                ) : (
                  <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
                )}
                <span className="text-slate-700 dark:text-slate-200">{step}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Quick Actions */}
      <section aria-labelledby="quick-actions-heading">
        <h2
          id="quick-actions-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          {dash.quickActionsTitle}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-800 shadow-xs transition-all hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-indigo-700"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  {action.label}
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Live Data Panels */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{dash.recentDocsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
            ) : recentDocs.length === 0 ? (
              <StateNotice variant="empty" title={t.states.emptyTitle} description={dash.recentDocsEmpty} />
            ) : (
              <ul className="space-y-2.5">
                {recentDocs.map((doc) => (
                  <li key={doc.documentId} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-3 text-xs dark:border-slate-800">
                    <Link href="/documents" className="truncate font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-200">
                      {doc.fileName}
                    </Link>
                    <Badge variant={doc.status === "ready" ? "success" : doc.status === "failed" ? "danger" : "warning"}>
                      {doc.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{dash.upcomingTasksTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
            ) : upcomingTasks.length === 0 ? (
              <StateNotice variant="empty" title={t.states.emptyTitle} description={dash.upcomingTasksEmpty} />
            ) : (
              <ul className="space-y-2.5">
                {upcomingTasks.map((tk) => (
                  <li key={tk.taskId} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-3 text-xs dark:border-slate-800">
                    <Link href="/planner" className="truncate font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-200">
                      {tk.title}
                    </Link>
                    <Badge variant="neutral">{tk.dueDate}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{dash.recentActivityTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
            ) : recentActivity.length === 0 ? (
              <StateNotice variant="empty" title={t.states.emptyTitle} description={dash.recentActivityEmpty} />
            ) : (
              <ul className="space-y-2.5">
                {recentActivity.map((ev) => (
                  <li key={ev.eventId} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-3 text-xs dark:border-slate-800">
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">{ev.label}</span>
                    <Badge variant="neutral">{ev.eventType.replace("_", " ")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
