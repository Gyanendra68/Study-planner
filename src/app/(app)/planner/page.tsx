"use client";

import React, { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Circle, Clock, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StateNotice } from "@/components/ui/state-notice";
import type { StudyTask } from "@/types/study";

export default function PlannerPage() {
  const { t } = useLanguage();
  const { getIdToken } = useAuth();
  const page = t.pages.planner;

  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [filter, setFilter] = useState<"all" | "pending" | "completed">("all");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [estimatedMinutes, setEstimatedMinutes] = useState("45");

  useEffect(() => {
    let active = true;
    async function load() {
      const token = await getIdToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetch("/api/tasks?limit=50", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (active && res.ok) {
          setTasks((data.tasks ?? []) as StudyTask[]);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(estimatedMinutes);
    if (title.trim().length < 2 || subject.trim().length < 1 || !dueDate || !Number.isFinite(mins)) {
      setError("Please fill in task title, subject, due date, and minutes.");
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim(),
          dueDate,
          estimatedMinutes: Math.min(Math.max(Math.round(mins), 5), 600),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to create task.");
      setTasks((prev) => [data.task as StudyTask, ...prev]);
      setTitle("");
      setSubject("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (task: StudyTask) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/tasks/${task.taskId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ completed: !task.completed }),
    });
    if (res.ok) {
      const data = (await res.json()) as { task: StudyTask };
      setTasks((prev) => prev.map((tk) => (tk.taskId === task.taskId ? data.task : tk)));
    }
  };

  const handleDelete = async (taskId: string) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setTasks((prev) => prev.filter((tk) => tk.taskId !== taskId));
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const filteredTasks = tasks.filter((tk) => {
    if (filter === "pending") return !tk.completed;
    if (filter === "completed") return tk.completed;
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {page.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{page.subtitle}</p>
      </div>

      {/* Add Task Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{page.addTask}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <Input
                name="title"
                label={page.taskTitle}
                placeholder={page.taskPlaceholder}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <Input
              name="subject"
              label={page.subject}
              placeholder={page.subjectPlaceholder}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
            <Input
              name="dueDate"
              type="date"
              label={page.dueDate}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  name="estimatedMinutes"
                  type="number"
                  min={5}
                  max={600}
                  label={page.minutes}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" isLoading={creating}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error ? <StateNotice variant="error" title={t.states.errorTitle} description={error} /> : null}

      {/* Filter Tabs */}
      <div className="flex gap-2">
        {(["all", "pending", "completed"] as const).map((tab) => (
          <Button
            key={tab}
            size="sm"
            variant={filter === tab ? "primary" : "outline"}
            onClick={() => setFilter(tab)}
          >
            {page[tab]}
          </Button>
        ))}
      </div>

      {/* Task List */}
      {loading ? (
        <StateNotice variant="loading" title={t.states.loadingTitle} description={t.states.loadingBody} />
      ) : filteredTasks.length === 0 ? (
        <StateNotice variant="empty" title={t.states.emptyTitle} description={page.emptyBody} />
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const isOverdue = !task.completed && task.dueDate < today;
            return (
              <Card key={task.taskId}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => void handleToggle(task)}
                      aria-label={`Toggle ${task.title}`}
                      className="mt-0.5 shrink-0 text-indigo-600 dark:text-indigo-400 cursor-pointer"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          task.completed
                            ? "text-slate-400 line-through dark:text-slate-500"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <Badge variant="brand">{task.subject}</Badge>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" aria-hidden="true" />
                          {task.dueDate}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {task.estimatedMinutes} min
                        </span>
                        {isOverdue ? <Badge variant="danger">{page.overdue}</Badge> : null}
                      </div>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDelete(task.taskId)}
                    aria-label={`Delete ${task.title}`}
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
