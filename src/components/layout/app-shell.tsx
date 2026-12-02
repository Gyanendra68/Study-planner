"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  NotebookPen,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { BrandLogo, LanguageSwitcher, ThemeToggle } from "./controls";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  href: string;
  key: keyof ReturnType<typeof useLanguage>["t"]["nav"];
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/documents", key: "documents", icon: FileText },
  { href: "/chat", key: "chat", icon: MessageSquareText },
  { href: "/notes", key: "notes", icon: NotebookPen },
  { href: "/quiz", key: "quiz", icon: HelpCircle },
  { href: "/flashcards", key: "flashcards", icon: Layers },
  { href: "/planner", key: "planner", icon: CalendarCheck2 },
  { href: "/analytics", key: "analytics", icon: BarChart3 },
  { href: "/settings", key: "settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const { user, profile, signOut, sendVerification } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dismissedVerification, setDismissedVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/sign-in");
    } finally {
      setSigningOut(false);
    }
  };

  const handleSendVerification = async () => {
    try {
      await sendVerification();
      setVerificationSent(true);
    } catch {
      // Non-blocking reminder; ignore transient rate-limit silently
    }
  };

  const displayName = profile?.displayName ?? user?.displayName ?? user?.email ?? "Student";
  const showVerificationBanner = Boolean(user && !user.emailVerified && !dismissedVerification);

  const navLinks = (onNavigate?: () => void, isCollapsed = false) => (
    <nav aria-label="Workspace navigation" className="flex flex-1 flex-col gap-1 px-3 py-4">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={isCollapsed ? t.nav[item.key] : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
              active
                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100",
              isCollapsed && "justify-center px-2"
            )}
          >
            <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            {!isCollapsed ? <span>{t.nav[item.key]}</span> : null}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#090d16]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:dark:border-slate-800 lg:dark:bg-slate-950/90 transition-all duration-200",
          collapsed ? "lg:w-20" : "lg:w-64"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <BrandLogo compact={collapsed} href="/dashboard" />
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {navLinks(undefined, collapsed)}

        <div className="border-t border-slate-200 p-3 dark:border-slate-800 space-y-2">
          {!collapsed && user ? (
            <div className="truncate px-2 text-xs text-slate-500 dark:text-slate-400">
              <p className="truncate font-semibold text-slate-800 dark:text-slate-200">{displayName}</p>
              <p className="truncate">{user.email}</p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-label={t.nav.signOut}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer",
              collapsed && "px-1"
            )}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!collapsed ? <span>{signingOut ? t.auth.signingOut : t.nav.signOut}</span> : null}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-slate-950">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <BrandLogo href="/dashboard" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={t.nav.closeMenu}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navLinks(() => setMobileOpen(false), false)}
            <div className="border-t border-slate-200 p-4 dark:border-slate-800 space-y-2">
              {user ? (
                <p className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">{displayName}</p>
              ) : null}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {signingOut ? t.auth.signingOut : t.nav.signOut}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-950/85">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t.nav.openMenu}
              className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo compact href="/dashboard" />
            </div>
            <Badge variant="brand" className="hidden sm:inline-flex">
              {displayName}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        {/* Optional Non-Blocking Email Verification Reminder (Per Owner Decision #3) */}
        {showVerificationBanner ? (
          <div className="border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 sm:px-6 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{verificationSent ? t.auth.verificationSent : t.auth.verificationBanner}</span>
              </div>
              <div className="flex items-center gap-2">
                {!verificationSent ? (
                  <button
                    type="button"
                    onClick={handleSendVerification}
                    className="rounded-lg bg-amber-900/10 px-2.5 py-1 font-semibold hover:bg-amber-900/20 dark:bg-amber-100/10 dark:hover:bg-amber-100/20 cursor-pointer"
                  >
                    {t.auth.sendVerification}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setDismissedVerification(true)}
                  aria-label="Dismiss reminder"
                  className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium hover:bg-amber-200/60 dark:hover:bg-amber-900/50 cursor-pointer"
                >
                  ×
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
