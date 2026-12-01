"use client";

import React from "react";
import Link from "next/link";
import { BookOpenCheck, Languages, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { useLanguage } from "@/components/providers/language-provider";
import { cn } from "@/lib/utils";

export function BrandLogo({ compact = false, href = "/" }: { compact?: boolean; href?: string }) {
  const { t } = useLanguage();
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
        <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact ? (
        <span className="flex flex-col leading-tight">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            {t.brand.name}
          </span>
          <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
            {t.brand.badge}
          </span>
        </span>
      ) : null}
    </Link>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { t } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t.controls.toggleTheme}
      title={t.controls.toggleTheme}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer",
        className
      )}
    >
      {resolvedTheme === "dark" ? (
        <>
          <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span className="hidden sm:inline">{t.controls.themeLight}</span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <span className="hidden sm:inline">{t.controls.themeDark}</span>
        </>
      )}
    </button>
  );
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t.controls.languageLabel}
      className={cn(
        "inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900",
        className
      )}
    >
      <span className="px-2 text-slate-400 dark:text-slate-500" aria-hidden="true">
        <Languages className="h-3.5 w-3.5" />
      </span>
      <button
        type="button"
        onClick={() => setLanguage("en")}
        aria-pressed={language === "en"}
        className={cn(
          "rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
          language === "en"
            ? "bg-indigo-600 text-white"
            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        )}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage("hi")}
        aria-pressed={language === "hi"}
        className={cn(
          "rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
          language === "hi"
            ? "bg-indigo-600 text-white"
            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        )}
      >
        हिन्दी
      </button>
    </div>
  );
}
