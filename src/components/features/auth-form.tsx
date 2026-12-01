"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Info, ShieldAlert } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { formatFirebaseAuthError } from "@/lib/auth/errors";
import { BrandLogo, LanguageSwitcher, ThemeToggle } from "@/components/layout/controls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export interface AuthFormProps {
  mode: "sign-in" | "sign-up" | "reset-password";
}

export function AuthForm({ mode }: AuthFormProps) {
  const { t, language } = useLanguage();
  const { user, isConfigured, signIn, signUp, resetPassword } = useAuth();
  const router = useRouter();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (user && mode !== "reset-password") {
      router.replace("/dashboard");
    }
  }, [mode, router, user]);

  const title =
    mode === "sign-in"
      ? t.auth.signInTitle
      : mode === "sign-up"
        ? t.auth.signUpTitle
        : t.auth.resetTitle;

  const subtitle =
    mode === "sign-in"
      ? t.auth.signInSubtitle
      : mode === "sign-up"
        ? t.auth.signUpSubtitle
        : t.auth.resetSubtitle;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (mode !== "reset-password" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (mode === "sign-up" && displayName.trim().length < 2) {
      setError("Please enter your display name.");
      return;
    }

    if (!isConfigured) {
      setError(t.auth.setupRequiredBody);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "sign-in") {
        await signIn({ email, password });
        router.push("/dashboard");
      } else if (mode === "sign-up") {
        await signUp({ displayName, email, password });
        router.push("/dashboard");
      } else {
        await resetPassword(email);
        setInfoMessage(t.auth.resetSent);
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err, language));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-[#090d16]">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
        <BrandLogo href="/" />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          {isConfigured ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t.auth.phaseBannerTitle}</p>
                <p className="mt-0.5 opacity-90">{t.auth.phaseBannerBody}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t.auth.setupRequiredTitle}</p>
                <p className="mt-0.5 opacity-90">{t.auth.setupRequiredBody}</p>
              </div>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-xl">{title}</CardTitle>
              <CardDescription>{subtitle}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {mode === "sign-up" ? (
                  <Input
                    name="displayName"
                    type="text"
                    label={t.auth.displayNameLabel}
                    placeholder={t.auth.displayNamePlaceholder}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                ) : null}

                <Input
                  name="email"
                  type="email"
                  label={t.auth.emailLabel}
                  placeholder={t.auth.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />

                {mode !== "reset-password" ? (
                  <Input
                    name="password"
                    type="password"
                    label={t.auth.passwordLabel}
                    placeholder={t.auth.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                ) : null}

                {error ? (
                  <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                    {error}
                  </p>
                ) : null}

                {infoMessage ? (
                  <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    {infoMessage}
                  </p>
                ) : null}

                <Button type="submit" className="w-full" size="lg" isLoading={submitting}>
                  {mode === "sign-in"
                    ? t.nav.signIn
                    : mode === "sign-up"
                      ? t.nav.signUp
                      : t.auth.resetTitle}
                </Button>
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                {mode === "sign-in" ? (
                  <>
                    <Link href="/reset-password" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                      {t.auth.forgotPassword}
                    </Link>
                    <span>
                      {t.auth.noAccount}{" "}
                      <Link href="/sign-up" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                        {t.nav.signUp}
                      </Link>
                    </span>
                  </>
                ) : mode === "sign-up" ? (
                  <span className="w-full text-center">
                    {t.auth.hasAccount}{" "}
                    <Link href="/sign-in" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                      {t.nav.signIn}
                    </Link>
                  </span>
                ) : (
                  <Link href="/sign-in" className="w-full text-center font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                    {t.auth.backToSignIn}
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
