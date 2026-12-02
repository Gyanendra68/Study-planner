"use client";

import React, { useEffect, useState } from "react";
import { Award, CheckCircle2, Clock, Layers } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StateNotice } from "@/components/ui/state-notice";
import type { AnalyticsSummary } from "@/lib/analytics/compute";

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const { getIdToken } = useAuth();
  const page = t.pages.analytics;

  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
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
        const res = await fetch("/api/analytics", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Could not load analytics.");
        if (active) setData(json.analytics as AnalyticsSummary);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  const hasAnyData =
    data &&
    (data.totalDocuments > 0 ||
      data.completedTasks > 0 ||
      data.pendingTasks > 0 ||
      data.completedQuizzes > 0 ||
      data.flashcardsTotal > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {page.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
      </div>

      {error ? <StateNotice variant="error" title={t.states.errorTitle} description={error} /> : null}

      {loading ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : !data || !hasAnyData ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <>
          {/* Real KPI Summary */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="flex items-center gap-3 p-5">
                <Award className="h-8 w-8 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{page.avgScore}</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    {data.averageQuizPercentage !== null ? `${data.averageQuizPercentage}%` : "—"}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center gap-3 p-5">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{page.tasksDone}</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    {data.completedTasks} / {data.completedTasks + data.pendingTasks}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center gap-3 p-5">
                <Clock className="h-8 w-8 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{page.studyTime}</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    {data.completedStudyMinutes} min
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center gap-3 p-5">
                <Layers className="h-8 w-8 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{page.cardsMastered}</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    {data.flashcardsKnown} / {data.flashcardsTotal}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Real Quiz Trend Bar Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{page.quizTrendTitle}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.quizTrend.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{page.noQuizzes}</p>
                ) : (
                  <div className="space-y-3">
                    {data.quizTrend.map((item) => (
                      <div key={item.attemptId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {item.topic}
                          </span>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            {item.score}/{item.total} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Subject Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{page.subjectTitle}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.subjectBreakdown.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{page.noTasks}</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.subjectBreakdown.map((sub) => (
                      <div
                        key={sub.subject}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.subject}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="success">{sub.completedCount} done</Badge>
                          <Badge variant="neutral">{sub.completedMinutes} min</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Activity Feed */}
          {data.recentActivity.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{page.activityTitle}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.recentActivity.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 text-xs dark:border-slate-800"
                  >
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">{ev.label}</span>
                    <Badge variant="neutral">{ev.eventType.replace("_", " ")}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
