import React from "react";
import { AlertCircle, CheckCircle2, Inbox, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export interface StateNoticeProps {
  variant: "loading" | "empty" | "error" | "success";
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function StateNotice({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StateNoticeProps) {
  const iconMap = {
    loading: <Loader2 className="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-400" aria-hidden="true" />,
    empty: <Inbox className="h-6 w-6 text-slate-500 dark:text-slate-400" aria-hidden="true" />,
    error: <AlertCircle className="h-6 w-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />,
    success: <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
  };

  const containerStyle = {
    loading: "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50",
    empty: "border-dashed border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/40",
    error: "border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30",
    success: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30",
  };

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border p-8 text-center",
        containerStyle[variant],
        className
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-xs dark:bg-slate-900">
        {iconMap[variant]}
      </div>
      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">{description}</p>
      {actionLabel && onAction ? (
        <Button onClick={onAction} variant={variant === "error" ? "danger" : "outline"} size="sm" className="mt-4">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
