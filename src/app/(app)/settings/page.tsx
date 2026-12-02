"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/providers/language-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export default function SettingsPage() {
  const { t, language } = useLanguage();
  const { theme } = useTheme();
  const { user, profile, updateUserProfile, resetPassword, signOut, getIdToken } = useAuth();
  const router = useRouter();
  const page = t.pages.settings;

  const [draftDisplayName, setDraftDisplayName] = useState<string | null>(null);
  const displayName = draftDisplayName ?? profile?.displayName ?? user?.displayName ?? "";
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    if (displayName.trim().length < 2) {
      setErrorMessage("Display name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile({ displayName: displayName.trim() });
      setDraftDisplayName(null);
      setStatusMessage(t.auth.profileSaved);
    } catch {
      setErrorMessage(t.states.errorTitle);
    } finally {
      setSaving(false);
    }
  };

  const handleThemeChange = async (option: "light" | "dark" | "system") => {
    setStatusMessage(null);
    await updateUserProfile({ theme: option });
    setStatusMessage(t.auth.profileSaved);
  };

  const handleLanguageChange = async (next: "en" | "hi") => {
    setStatusMessage(null);
    await updateUserProfile({ preferredLanguage: next });
    setStatusMessage(t.auth.profileSaved);
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await resetPassword(user.email);
      setStatusMessage(t.auth.resetSent);
    } catch {
      setErrorMessage(t.states.errorTitle);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteText.trim() !== "DELETE") return;
    const token = await getIdToken();
    if (!token) return;

    setDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data?.error?.message ?? "Account deletion failed.");
      }
      await signOut();
      router.replace("/");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Account deletion failed.");
      setDeleting(false);
    }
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
        <Badge variant="brand">{user?.email ?? t.states.phaseLabel}</Badge>
      </div>

      {statusMessage ? (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          {statusMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {errorMessage}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{page.appearanceTitle}</CardTitle>
          <CardDescription>{page.appearanceBody}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleSaveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                name="displayName"
                label={t.auth.displayNameLabel}
                value={displayName}
                onChange={(e) => setDraftDisplayName(e.target.value)}
              />
            </div>
            <Button type="submit" size="md" isLoading={saving}>
              Save
            </Button>
          </form>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.controls.toggleTheme}
            </p>
            <div className="flex flex-wrap gap-2">
              {(["light", "dark", "system"] as const).map((option) => (
                <Button
                  key={option}
                  variant={theme === option ? "primary" : "outline"}
                  size="sm"
                  onClick={() => handleThemeChange(option)}
                >
                  {option === "light"
                    ? t.controls.themeLight
                    : option === "dark"
                      ? t.controls.themeDark
                      : t.controls.themeSystem}
                </Button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.controls.languageLabel}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={language === "en" ? "primary" : "outline"}
                size="sm"
                onClick={() => handleLanguageChange("en")}
              >
                {t.controls.english}
              </Button>
              <Button
                variant={language === "hi" ? "primary" : "outline"}
                size="sm"
                onClick={() => handleLanguageChange("hi")}
              >
                {t.controls.hindi}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{page.accountTitle}</CardTitle>
          <CardDescription>{page.accountBody}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600 dark:text-slate-400">
            <p className="font-medium text-slate-800 dark:text-slate-200">{user?.email}</p>
            <p className="text-xs">
              Email status: {user?.emailVerified ? "Verified" : "Unverified (optional)"}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handlePasswordReset} disabled={!user?.email}>
            {t.auth.resetTitle}
          </Button>
        </CardContent>
      </Card>

      {/* Danger Zone: Cascade Account Deletion */}
      <Card className="border-rose-200 dark:border-rose-900/60">
        <CardHeader>
          <CardTitle className="text-rose-700 dark:text-rose-400">{page.dangerTitle}</CardTitle>
          <CardDescription>{page.dangerBody}</CardDescription>
        </CardHeader>
        <CardContent>
          {!showDeleteBox ? (
            <Button variant="danger" size="sm" onClick={() => setShowDeleteBox(true)}>
              {page.deleteTrigger}
            </Button>
          ) : (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/60 dark:bg-rose-950/20">
              <Input
                name="confirmDelete"
                label={page.deleteConfirmPrompt}
                placeholder="DELETE"
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={deleteText.trim() !== "DELETE"}
                  isLoading={deleting}
                  onClick={handleDeleteAccount}
                >
                  {page.deleteConfirmButton}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowDeleteBox(false);
                    setDeleteText("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
