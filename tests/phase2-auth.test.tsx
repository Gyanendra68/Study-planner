import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { LanguageProvider } from "@/components/providers/language-provider";

// --- Hoisted Mocks ---
const mockVerifyIdToken = vi.fn();
const mockDocGet = vi.fn();
const mockDocSet = vi.fn();
const mockAdminConfig = vi.fn();
const mockReplace = vi.fn();
const mockPush = vi.fn();

const mockUseAuth = vi.fn();

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () => (mockAdminConfig() ? { verifyIdToken: mockVerifyIdToken } : null),
  getAdminDb: () =>
    mockAdminConfig()
      ? {
          collection: () => ({
            doc: (uid: string) => ({
              _uid: uid,
              get: () => mockDocGet(uid),
              set: (data: unknown, opts?: unknown) =>
                opts !== undefined ? mockDocSet(uid, data, opts) : mockDocSet(uid, data),
            }),
          }),
        }
      : null,
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  usePathname: () => "/dashboard",
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { AuthError, assertOwnership, requireAuth } from "@/lib/auth/server";
import { GET as getProfile, PATCH as patchProfile, POST as postProfile } from "@/app/api/profile/route";
import { AuthGuard } from "@/components/layout/auth-guard";
import { AuthForm } from "@/components/features/auth-form";
import { formatFirebaseAuthError } from "@/lib/auth/errors";
import fs from "node:fs";
import path from "node:path";

describe("Phase 2 — Authentication, Authorization & Profile Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAdminConfig.mockReturnValue(true);
    mockDocSet.mockResolvedValue(undefined);
  });

  it("blocks requests with missing or invalid Firebase ID tokens (401)", async () => {
    const noHeaderReq = new Request("http://localhost:3001/api/profile");
    await expect(requireAuth(noHeaderReq)).rejects.toMatchObject({ status: 401, code: "auth/missing-token" });

    mockVerifyIdToken.mockRejectedValueOnce(new Error("expired"));
    const badTokenReq = new Request("http://localhost:3001/api/profile", {
      headers: { Authorization: "Bearer bad-token" },
    });
    await expect(requireAuth(badTokenReq)).rejects.toMatchObject({ status: 401, code: "auth/invalid-token" });
  });

  it("returns 503 when Firebase Admin SDK is not configured", async () => {
    mockAdminConfig.mockReturnValue(false);
    const req = new Request("http://localhost:3001/api/profile", {
      headers: { Authorization: "Bearer some-token" },
    });
    const res = await getProfile(req);
    expect(res.status).toBe(503);
  });

  it("enforces strict User A vs User B resource ownership (403)", () => {
    expect(() => assertOwnership("user-A", "user-A")).not.toThrow();
    expect(() => assertOwnership("user-B", "user-A")).toThrow(AuthError);
    try {
      assertOwnership("user-B", "user-A");
    } catch (err) {
      expect((err as AuthError).status).toBe(403);
    }
  });

  it("creates and updates only the authenticated user's profile on /api/profile", async () => {
    mockVerifyIdToken.mockResolvedValue({
      uid: "user-A",
      email: "usera@college.edu",
      email_verified: false,
      name: "User A",
    });
    mockDocGet.mockResolvedValue({ exists: false, data: () => null });

    const createReq = new Request("http://localhost:3001/api/profile", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-A",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        displayName: "Aarav",
        preferredLanguage: "hi",
        theme: "dark",
      }),
    });

    const createRes = await postProfile(createReq);
    expect(createRes.status).toBe(201);
    expect(mockDocSet).toHaveBeenCalledWith(
      "user-A",
      expect.objectContaining({
        uid: "user-A",
        displayName: "Aarav",
        preferredLanguage: "hi",
        theme: "dark",
      })
    );

    // Attempt PATCH with invalid empty body -> 400
    const badPatch = new Request("http://localhost:3001/api/profile", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer valid-A",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const badRes = await patchProfile(badPatch);
    expect(badRes.status).toBe(400);
  });

  it("blocks unauthenticated users from protected content and redirects to /sign-in", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      profile: null,
      loading: false,
      isConfigured: true,
    });

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AuthGuard>
            <div>Secret Dashboard</div>
          </AuthGuard>
        </LanguageProvider>
      </ThemeProvider>
    );

    expect(screen.queryByText("Secret Dashboard")).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/sign-in");
  });

  it("allows authenticated users through AuthGuard", () => {
    mockUseAuth.mockReturnValue({
      user: { uid: "u1", email: "u1@edu.in", emailVerified: false },
      profile: null,
      loading: false,
      isConfigured: true,
    });

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AuthGuard>
            <div>Protected Dashboard Content</div>
          </AuthGuard>
        </LanguageProvider>
      </ThemeProvider>
    );

    expect(screen.getByText("Protected Dashboard Content")).toBeInTheDocument();
  });

  it("submits AuthForm sign-up and navigates immediately to /dashboard", async () => {
    const signUp = vi.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue({
      user: null,
      profile: null,
      loading: false,
      isConfigured: true,
      signUp,
      signIn: vi.fn(),
      resetPassword: vi.fn(),
    });

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AuthForm mode="sign-up" />
        </LanguageProvider>
      </ThemeProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "Priya Verma" } });
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: "priya@uni.edu" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "Password123!" } });
    fireEvent.click(screen.getByRole("button", { name: /Get Started Free/i }));

    await waitFor(() => {
      expect(signUp).toHaveBeenCalledWith({
        displayName: "Priya Verma",
        email: "priya@uni.edu",
        password: "Password123!",
      });
      expect(mockPush).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("maps Firebase auth error codes cleanly in English and Hindi", () => {
    expect(formatFirebaseAuthError({ code: "auth/invalid-credential" }, "en")).toMatch(/Incorrect email/i);
    expect(formatFirebaseAuthError({ code: "auth/invalid-credential" }, "hi")).toMatch(/गलत ईमेल/i);
  });

  it("defines strict ownerUid isolation rules in firestore.rules", () => {
    const rules = fs.readFileSync(path.join(process.cwd(), "firestore.rules"), "utf8");
    expect(rules).toContain("allow read, write: if false;");
    expect(rules).toContain("match /users/{userId}");
    expect(rules).toContain("match /documents/{documentId}");
    expect(rules).toContain("match /studyTasks/{taskId}");
    expect(rules).toContain("match /quizAttempts/{attemptId}");
    expect(rules).toContain("resource.data.ownerUid == request.auth.uid");
  });
});
