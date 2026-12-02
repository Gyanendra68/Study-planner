import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { LanguageProvider } from "@/components/providers/language-provider";
import { AppShell } from "@/components/layout/app-shell";
import WorkspaceError from "@/app/(app)/error";

const mockVerifyIdToken = vi.fn();

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ verifyIdToken: mockVerifyIdToken }),
  getAdminDb: () => ({}),
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { uid: "u1", email: "u1@uni.edu", displayName: "Student", emailVerified: true },
    profile: null,
    loading: false,
    isConfigured: true,
    signOut: vi.fn(),
    sendVerification: vi.fn(),
  }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { GET as getDocuments } from "@/app/api/documents/route";
import { GET as getNotes } from "@/app/api/ai/notes/route";
import { GET as getQuizzes } from "@/app/api/ai/quiz/route";
import { GET as getFlashcards } from "@/app/api/flashcards/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getAnalytics } from "@/app/api/analytics/route";
import { GET as getTasks } from "@/app/api/tasks/route";
import { DELETE as deleteAccount } from "@/app/api/account/route";

function walkFiles(dir: string, filter: (name: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, filter));
    else if (filter(entry.name)) out.push(full);
  }
  return out;
}

describe("Phase 6 — Security Hardening, Secret Hygiene & Accessibility", () => {
  it("ensures every protected API route enforces requireAuth", () => {
    const apiRoot = path.join(process.cwd(), "src", "app", "api");
    const routeFiles = walkFiles(apiRoot, (n) => n === "route.ts").filter(
      (file) => !file.endsWith(`${path.sep}health${path.sep}route.ts`)
    );
    expect(routeFiles.length).toBeGreaterThanOrEqual(16);

    for (const file of routeFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `${file} must call requireAuth`).toMatch(/requireAuth\s*\(/);
    }
  });

  it("ensures no server secrets are exposed via NEXT_PUBLIC_ or hardcoded in src/", () => {
    const srcRoot = path.join(process.cwd(), "src");
    const files = walkFiles(srcRoot, (n) => n.endsWith(".ts") || n.endsWith(".tsx"));

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/NEXT_PUBLIC_GEMINI/);
      expect(content).not.toMatch(/NEXT_PUBLIC_FIREBASE_ADMIN/);
      expect(content).not.toMatch(/BEGIN PRIVATE KEY/);
    }
  });

  it("verifies .gitignore protects .env.local and .local-storage while .env.example has placeholders only", () => {
    const gitignore = fs.readFileSync(path.join(process.cwd(), ".gitignore"), "utf8");
    expect(gitignore).toContain(".env*");
    expect(gitignore).toContain("!.env.example");
    expect(gitignore).toContain("/.local-storage/");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("GEMINI_API_KEY=your_gemini_api_key");
    expect(envExample).not.toContain("AQ.Ab8RN6");
    expect(envExample).not.toContain("MIIEvwIBADAN");
  });

  it("rejects unauthenticated requests (401) across all protected GET/DELETE routes", async () => {
    const handlers = [
      () => getDocuments(new Request("http://localhost:3001/api/documents")),
      () => getNotes(new Request("http://localhost:3001/api/ai/notes")),
      () => getQuizzes(new Request("http://localhost:3001/api/ai/quiz")),
      () => getFlashcards(new Request("http://localhost:3001/api/flashcards")),
      () => getDashboard(new Request("http://localhost:3001/api/dashboard")),
      () => getAnalytics(new Request("http://localhost:3001/api/analytics")),
      () => getTasks(new Request("http://localhost:3001/api/tasks")),
      () => deleteAccount(new Request("http://localhost:3001/api/account", { method: "DELETE" })),
    ];

    for (const call of handlers) {
      const res = await call();
      expect(res.status).toBe(401);
    }
  });

  it("closes mobile navigation drawer with Escape key and supports recoverable error boundary", () => {
    const reset = vi.fn();
    render(
      <ThemeProvider>
        <LanguageProvider>
          <AppShell>
            <WorkspaceError error={new Error("boom")} reset={reset} />
          </AppShell>
        </LanguageProvider>
      </ThemeProvider>
    );

    // Open mobile drawer and press Escape
    fireEvent.click(screen.getByRole("button", { name: /Open navigation menu/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Error boundary retry
    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
