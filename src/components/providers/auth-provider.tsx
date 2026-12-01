"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type User,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseClientAuth, getFirebaseClientDb } from "@/lib/firebase/client";
import { isFirebaseClientConfigured } from "@/lib/firebase/config";
import { useLanguage } from "./language-provider";
import { useTheme } from "./theme-provider";
import type { LanguageCode, ThemePreference, UserProfile } from "@/types/study";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isConfigured: boolean;
  signUp: (params: { displayName: string; email: string; password: string }) => Promise<void>;
  signIn: (params: { email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  sendVerification: () => Promise<void>;
  updateUserProfile: (updates: Partial<Pick<UserProfile, "displayName" | "preferredLanguage" | "theme" | "onboardingCompleted">>) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function syncProfileWithBackend(
  firebaseUser: User,
  defaults?: { displayName?: string; preferredLanguage?: LanguageCode; theme?: ThemePreference }
): Promise<UserProfile> {
  const token = await firebaseUser.getIdToken();
  const method = defaults?.displayName ? "POST" : "GET";

  try {
    const res = await fetch("/api/profile", {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      ...(method === "POST"
        ? {
            body: JSON.stringify({
              displayName: defaults?.displayName,
              preferredLanguage: defaults?.preferredLanguage ?? "en",
              theme: defaults?.theme ?? "system",
            }),
          }
        : {}),
    });

    if (res.ok) {
      const data = (await res.json()) as { profile: UserProfile };
      return data.profile;
    }
  } catch {
    // Fallback to client Firestore when Admin SDK env vars are still being configured
  }

  const db = getFirebaseClientDb();
  const now = new Date().toISOString();
  const fallback: UserProfile = {
    uid: firebaseUser.uid,
    displayName: defaults?.displayName ?? firebaseUser.displayName ?? firebaseUser.email?.split("@")[0] ?? "Student",
    email: firebaseUser.email ?? "",
    emailVerified: firebaseUser.emailVerified,
    preferredLanguage: defaults?.preferredLanguage ?? "en",
    theme: defaults?.theme ?? "system",
    onboardingCompleted: false,
    createdAt: now,
    updatedAt: now,
  };

  if (db) {
    const ref = doc(db, "users", firebaseUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists() && !defaults?.displayName) {
      return { ...(snap.data() as UserProfile), emailVerified: firebaseUser.emailVerified };
    }
    await setDoc(ref, fallback, { merge: true });
  }

  return fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const isConfigured = isFirebaseClientConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isConfigured);
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        const synced = await syncProfileWithBackend(nextUser);
        setProfile(synced);
        if (synced.preferredLanguage === "en" || synced.preferredLanguage === "hi") {
          setLanguage(synced.preferredLanguage);
        }
        if (synced.theme === "light" || synced.theme === "dark" || synced.theme === "system") {
          setTheme(synced.theme);
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signUp = useCallback(
    async ({ displayName, email, password }: { displayName: string; email: string; password: string }) => {
      const auth = getFirebaseClientAuth();
      if (!auth) throw new Error("Firebase is not configured.");

      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await firebaseUpdateProfile(cred.user, { displayName: displayName.trim() });
      const created = await syncProfileWithBackend(cred.user, {
        displayName: displayName.trim(),
        preferredLanguage: language,
        theme,
      });
      setUser(cred.user);
      setProfile(created);
    },
    [language, theme]
  );

  const signIn = useCallback(async ({ email, password }: { email: string; password: string }) => {
    const auth = getFirebaseClientAuth();
    if (!auth) throw new Error("Firebase is not configured.");

    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const synced = await syncProfileWithBackend(cred.user);
    setUser(cred.user);
    setProfile(synced);
  }, []);

  const signOut = useCallback(async () => {
    const auth = getFirebaseClientAuth();
    if (!auth) return;
    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const auth = getFirebaseClientAuth();
    if (!auth) throw new Error("Firebase is not configured.");
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const sendVerification = useCallback(async () => {
    const auth = getFirebaseClientAuth();
    if (!auth?.currentUser) throw new Error("No signed-in user.");
    await sendEmailVerification(auth.currentUser);
  }, []);

  const updateUserProfile = useCallback(
    async (
      updates: Partial<Pick<UserProfile, "displayName" | "preferredLanguage" | "theme" | "onboardingCompleted">>
    ) => {
      if (!user) return;
      if (updates.preferredLanguage) setLanguage(updates.preferredLanguage);
      if (updates.theme) setTheme(updates.theme);

      const token = await user.getIdToken();
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });

      if (res.ok) {
        const data = (await res.json()) as { profile: UserProfile };
        setProfile(data.profile);
        return;
      }

      const db = getFirebaseClientDb();
      if (db) {
        const next = {
          ...(profile ?? {
            uid: user.uid,
            displayName: user.displayName ?? "Student",
            email: user.email ?? "",
            emailVerified: user.emailVerified,
            preferredLanguage: language,
            theme,
            onboardingCompleted: false,
            createdAt: new Date().toISOString(),
          }),
          ...updates,
          updatedAt: new Date().toISOString(),
        };
        await setDoc(doc(db, "users", user.uid), next, { merge: true });
        setProfile(next);
      }
    },
    [language, profile, setLanguage, setTheme, theme, user]
  );

  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isConfigured,
        signUp,
        signIn,
        signOut,
        resetPassword,
        sendVerification,
        updateUserProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
