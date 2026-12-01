import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { LanguageProvider } from "@/components/providers/language-provider";
import { LandingView } from "@/components/features/landing-view";
import { AuthForm } from "@/components/features/auth-form";
import { AppShell } from "@/components/layout/app-shell";
import DashboardPage from "@/app/(app)/dashboard/page";
import SettingsPage from "@/app/(app)/settings/page";
import { StateNotice } from "@/components/ui/state-notice";
import { en } from "@/lib/i18n/en";
import { hi } from "@/lib/i18n/hi";

const mockAuthState = {
  user: {
    uid: "user-123",
    email: "student@university.edu",
    displayName: "Aarav",
    emailVerified: false,
    getIdToken: vi.fn().mockResolvedValue("token-123"),
  },
  profile: {
    uid: "user-123",
    displayName: "Aarav",
    email: "student@university.edu",
    emailVerified: false,
    preferredLanguage: "en" as const,
    theme: "system" as const,
    onboardingCompleted: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  loading: false,
  isConfigured: true,
  signUp: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  resetPassword: vi.fn().mockResolvedValue(undefined),
  sendVerification: vi.fn().mockResolvedValue(undefined),
  updateUserProfile: vi.fn().mockResolvedValue(undefined),
  getIdToken: vi.fn().mockResolvedValue("token-123"),
};

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => mockAuthState,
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

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <LanguageProvider>{ui}</LanguageProvider>
    </ThemeProvider>
  );
}

describe("StudyPilot AI Phase 1 Foundation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ recentDocuments: [], recentActivity: [] }),
    }) as unknown as typeof fetch;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  it("renders landing page with brand tagline and toggles English/Hindi + Dark/Light mode", () => {
    renderWithProviders(<LandingView />);

    expect(screen.getByText(en.brand.tagline)).toBeInTheDocument();
    expect(screen.getByText(en.landing.heroTitle)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByText(hi.brand.tagline)).toBeInTheDocument();
    expect(screen.getByText(hi.landing.heroTitle)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /रंग थीम बदलें/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("renders AppShell navigation, optional email verification banner, and Dashboard onboarding", async () => {
    renderWithProviders(
      <AppShell>
        <DashboardPage />
      </AppShell>
    );

    expect(await screen.findByText(/Study Dashboard — Aarav/i)).toBeInTheDocument();
    expect(screen.getByText(en.pages.dashboard.onboardingTitle)).toBeInTheDocument();
    expect(screen.getByText(en.auth.verificationBanner)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss reminder" }));
    expect(screen.queryByText(en.auth.verificationBanner)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: en.nav.collapseSidebar }));
    expect(screen.getByRole("button", { name: en.nav.expandSidebar })).toBeInTheDocument();
  });

  it("triggers profile preference updates from SettingsPage", async () => {
    renderWithProviders(<SettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: en.controls.hindi }));
    await waitFor(() => {
      expect(mockAuthState.updateUserProfile).toHaveBeenCalledWith({ preferredLanguage: "hi" });
    });

    fireEvent.click(screen.getByRole("button", { name: en.controls.themeDark }));
    await waitFor(() => {
      expect(mockAuthState.updateUserProfile).toHaveBeenCalledWith({ theme: "dark" });
    });
  });

  it("validates AuthForm fields before submission", () => {
    renderWithProviders(<AuthForm mode="sign-up" />);

    fireEvent.click(screen.getByRole("button", { name: en.nav.signUp }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid email/i);
  });

  it("renders loading, empty, error, and success states cleanly", () => {
    const onRetry = vi.fn();
    render(
      <div>
        <StateNotice variant="loading" title="Loading" description="Wait" />
        <StateNotice variant="empty" title="Empty" description="No items" />
        <StateNotice variant="error" title="Error" description="Failed" actionLabel="Retry" onAction={onRetry} />
        <StateNotice variant="success" title="Success" description="Done" />
      </div>
    );

    expect(screen.getByText("Loading")).toBeInTheDocument();
    expect(screen.getByText("Empty")).toBeInTheDocument();
    expect(screen.getByText("Success")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps English and Hindi translation dictionaries structurally aligned", () => {
    expect(en.landing.features.length).toBe(hi.landing.features.length);
    expect(en.landing.workflowSteps.length).toBe(hi.landing.workflowSteps.length);
    expect(en.pages.dashboard.onboardingSteps.length).toBe(hi.pages.dashboard.onboardingSteps.length);
  });
});
