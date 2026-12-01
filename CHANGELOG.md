# Changelog

All notable changes to **StudyPilot AI** are documented in this file.

## [0.4.0] - 2026-12-01 (Phase 4: AI Document Chat, AI Notes & Quiz Generator)
### Added
- Server-only Gemini service layer (`@google/genai` in `src/lib/ai/gemini.ts`) with timeouts, JSON retry, and safe requestId logging.
- Per-user sliding-window rate limiter (`src/lib/rate-limit/limiter.ts`).
- Bounded page-aware retrieval (`src/lib/ai/retrieval.ts`) and prompt-injection hardened bilingual prompts (`src/lib/ai/prompts.ts`).
- Zod schemas (`src/lib/ai/schemas.ts`) and deterministic server-side quiz scorer (`src/lib/ai/quiz-score.ts`).
- API routes: `POST /api/ai/chat` (strict Document Mode with page citations + "not found" handling vs General Tutor Mode), `GET/POST /api/ai/notes`, `DELETE /api/ai/notes/[id]`, `GET/POST /api/ai/quiz`, and `POST /api/quiz/submit`.
- Interactive `/chat`, `/notes`, and `/quiz` workspace pages with EN/HI per-request switching and full persistence.
- `serverExternalPackages: ["unpdf", "firebase-admin"]` in `next.config.ts` for fast builds.
- Phase 4 test suite (`tests/phase4-ai.test.ts`).

## [0.3.0] - 2026-12-01 (Phase 3: Document Library, 10 MB PDF Upload & Text Extraction)
### Added
- Pluggable `StorageProvider` (`src/lib/storage/`) with path-traversal-safe `LocalStorageProvider` supporting 10 MB PDFs.
- Untrusted PDF validation (`src/lib/pdf/validate.ts`), page-aware `unpdf` extraction (`src/lib/pdf/extract.ts`), and overlapping chunker (`src/lib/pdf/chunk.ts`).
- Document Library & Dashboard APIs: `GET /api/documents` (paginated), `POST /api/documents/upload-ticket`, `PUT /api/documents/[id]/upload`, `POST /api/documents/[id]/process`, `PATCH/DELETE /api/documents/[id]` (cascade cleanup), and `GET /api/dashboard`.
- Interactive Document Library UI (`/documents`) with drag-and-drop upload, live progress stages, search, pagination, inline rename, delete confirmation, and Dashboard wiring.
- Phase 3 test suite (`tests/phase3-documents.test.ts`).

## [0.2.0] - 2026-12-01 (Phase 2: Accounts, Authentication & Firestore Security Rules)
### Added
- Firebase Client & Server Admin SDK configuration (`src/lib/firebase/config.ts`, `client.ts`, `admin.ts`) with safe missing-credential detection.
- Server-side Firebase ID token verification & ownership assertions (`src/lib/auth/server.ts`) and bilingual auth error mapping (`src/lib/auth/errors.ts`).
- Protected profile API route (`GET/POST/PATCH /api/profile`) with Zod validation and `uid` isolation.
- `AuthProvider` and `AuthGuard` blocking unauthenticated access to private workspace pages while allowing immediate dashboard access after sign-up with a non-blocking optional email-verification banner.
- `firestore.rules` and `firestore.indexes.json` enforcing strict `ownerUid == request.auth.uid` multi-tenant isolation across all collections.
- Updated `dev` and `start` scripts to run on `http://localhost:3001`.
- Phase 2 test suite (`tests/phase2-auth.test.tsx`).

## [0.1.0] - 2026-12-01 (Phase 1: Foundation, Design System & Core Layout)
### Added
- Project planning suite: `implementation_plan.md`, `architecture.md`, `database_design.md`, `setup_checklist.md`, and `risk_register.md`.
- Next.js (App Router) + TypeScript + Tailwind CSS foundation with Vitest & Testing Library test setup.
- `.env.example` with placeholder environment variables and `.gitignore` protecting `.env.local` and `.local-storage/`.
- Premium SaaS design system with Light/Dark theme switcher (`ThemeProvider`) and full English/Hindi (`en`/`hi`) UI translation support (`LanguageProvider`).
- Reusable accessible UI primitives (`Button`, `Card`, `Badge`, `StateNotice`, `Input`).
- Public Landing Page (`/`) and Auth UI shells (`/sign-in`, `/sign-up`, `/reset-password`).
- Responsive App Shell (desktop collapsible sidebar + mobile drawer/navigation) and Phase-1 scaffolds for `/dashboard`, `/documents`, `/chat`, `/notes`, `/quiz`, `/flashcards`, `/planner`, `/analytics`, and `/settings`.
