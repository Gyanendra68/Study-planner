# StudyPilot AI — Implementation Plan

**Product:** StudyPilot AI (*Learn Smarter. Study Faster. Achieve More.*)  
**Version:** 1.0 Planning Blueprint (aligned with PRD v1.0)  
**Target Budget:** \$0 Local-First MVP (free tiers only; no paid billing without explicit owner approval)  
**Tech Stack:** Next.js (App Router) + TypeScript, Tailwind CSS, Firebase Auth + Cloud Firestore, Pluggable Storage (`Local` / `Vercel Blob` / `Firebase Storage`), Server-side Gemini API

---

## Planning Philosophy & Working Rules
1. **Phase-by-phase delivery:** Each phase ends with working, tested functionality, lint/typecheck/build verification, a plain-language summary, and any single owner action needed next.
2. **No silent shortcuts:** Every feature in the PRD (P0 and P1) is included. No fake charts, fake metrics, or non-working buttons.
3. **Security & AI safety first:** Gemini API keys and Firebase Admin credentials stay strictly server-side. Uploaded PDFs are treated as untrusted data (prompt-injection hardened).
4. **Test after every phase:** Automated tests (unit/integration + security/isolation checks) and manual UI/responsive checks run before advancing.

---

## Confirmed Decisions (Approved by Owner)
1. **PDF File Storage & Hosting (Option A — \$0 Strictly No-Card):**
   - **Auth & Database:** Firebase **Spark (Free)** plan (Authentication + Cloud Firestore).
   - **PDF Storage:** Local disk storage (`./.local-storage/uploads`) during local development behind a pluggable `StorageProvider` interface; **Vercel Blob** or **Supabase Storage** for production (deferred until owner approves account setup).
   - **Hosting:** **Vercel Hobby** (\$0, no card, personal/non-commercial).
2. **Maximum PDF Size (10 MB per PDF):**
   - Upload pipeline designed to support **10 MB** without passing oversized binaries through serverless API routes in production (direct client-to-storage token/signed upload in production; local multipart upload in dev, followed by server-side extraction from storage).
3. **Email Verification on Sign-Up:**
   - Users enter the Dashboard immediately after sign-up, with a non-blocking **optional email verification reminder** banner until verified.

---

## Phase Overview & Dependencies

```text
Phase 0 (Planning — Current)
   │
   ▼  [Owner approves plan + confirms storage/hosting choice]
Phase 1 (Foundation: Next.js, Design System, Shell, Landing)
   │
   ▼  [Owner provides Firebase Client & Admin config in .env.local]
Phase 2 (Accounts, Auth & Firestore Security Rules)
   │
   ▼  [Storage choice active: Local dev disk / Blob / Firebase Storage]
Phase 3 (Document Library, PDF Upload & Page-Aware Extraction)
   │
   ▼  [Owner provides Gemini API key in .env.local]
Phase 4 (AI Study Tools: Document Chat, AI Notes, Quiz Generator)
   │
   ▼
Phase 5 (Planner, Flashcards, Analytics, EN/HI i18n & Settings)
   │
   ▼
Phase 6 (Hardening: Security Audit, Full Test Suite, Accessibility, Docs)
   │
   ▼  [Owner creates Vercel / Production accounts & sets prod env vars]
Phase 7 (Deployment & Live Smoke Verification)
```

---

## Detailed Phase Breakdown

### Phase 0 — Planning & Architecture (Current Phase)
- **Deliverables:**
  - `implementation_plan.md` (this file)
  - `architecture.md` (system architecture, data flows, free-tier analysis)
  - `database_design.md` (Firestore collections, indexes, security rules design, retention/deletion)
  - `setup_checklist.md` (accounts, credentials, owner steps)
  - `risk_register.md` (cost, privacy, security, AI, technical risks)
- **Exit Condition:** Owner reviews and approves plan and confirms open decisions.

---

### Phase 1 — Foundation, Design System & Core Layout
**Dependencies:** Owner approval of Phase 0. No cloud keys needed yet.
- **Tasks:**
  1. Initialize Next.js (App Router) + TypeScript + Tailwind CSS project inside workspace.
  2. Configure `.gitignore` (ensuring `.env.local`, local uploads, build artifacts are excluded), `.env.example`, `README.md`, and `CHANGELOG.md`.
  3. Set up ESLint, TypeScript strict mode, Vitest (unit/integration testing), and Playwright or component testing setup.
  4. Build Design System tokens & UI primitives (buttons, cards, inputs, badges, modals, skeleton loaders, error banners, empty states) with **Light & Dark theme** support.
  5. Build responsive navigation shell:
     - Desktop: collapsible/fixed left sidebar + top utility bar (theme toggle, EN/HI language switcher).
     - Mobile: compact header + slide-over drawer/bottom navigation.
  6. Build **Landing Page** (`/`) with StudyPilot AI branding, tagline, feature overview, honest scope/disclaimers (no fake testimonials or fake user counts), and Sign In / Sign Up CTAs.
  7. Build protected App Shell routes (scaffolded with clean empty/loading/auth-gate states) for:
     - `/dashboard`, `/documents`, `/chat`, `/notes`, `/quiz`, `/flashcards`, `/planner`, `/analytics`, `/settings`, `/sign-in`, `/sign-up`, `/reset-password`.
- **Exit Condition:** App runs locally (`npm run dev`), lint/typecheck/build pass, landing & shell pages are responsive on mobile, tablet, and desktop.

---

### Phase 2 — Accounts, Authentication & Firestore Security Rules
**Dependencies:** Phase 1 complete + Owner creates free Firebase project (Spark plan) and adds Firebase keys to `.env.local`.
- **Tasks:**
  1. Configure Firebase Client SDK (`src/lib/firebase/client.ts`) and Firebase Admin SDK (`src/lib/firebase/admin.ts`, server-only).
  2. Implement auth flows:
     - Email/password **Sign Up** (creates Firebase Auth user + Firestore `users/{uid}` profile).
     - **Sign In**, **Sign Out**, and **Password Reset** (`/reset-password`).
     - Server-side session/ID token verification helper (`requireAuth(request)`) for all private API routes.
     - Route protection for all private pages (`/dashboard`, `/documents`, etc.) redirecting unauthenticated visitors to `/sign-in`.
  3. Write `firestore.rules` enforcing strict `ownerUid == request.auth.uid` isolation across every collection (`users`, `documents`, `documentChunks`, `studyNotes`, `studyTasks`, `quizAttempts`, `flashcardSets`, `activityEvents`).
  4. Write auth & authorization tests (mocked/emulator tests verifying unauthenticated blocks and User A vs User B isolation).
- **Exit Condition:** Sign-up, sign-in, sign-out, password reset, and User A/B isolation checks pass; `users/{uid}` persists across refresh and re-login.

---

### Phase 3 — Document Library, PDF Upload & Text Extraction
**Dependencies:** Phase 2 complete + Storage provider confirmed (local dev folder works immediately with \$0).
- **Tasks:**
  1. Implement `StorageProvider` abstraction (`src/lib/storage/`):
     - `LocalStorageProvider` for local development (`./.local-storage/uploads`, gitignored).
     - Production adapter (`VercelBlobStorageProvider` or `FirebaseStorageProvider`, based on owner choice) + storage rules if Firebase Storage is chosen.
  2. Implement PDF upload API (`POST /api/documents/upload`) with strict untrusted-input checks:
     - Verify Firebase ID token.
     - Validate file extension (`.pdf`), MIME type (`application/pdf`), magic bytes (`%PDF-`), and size limit (e.g., 4 MB default).
     - Enforce per-user document quota (e.g., max 20 documents / configurable).
  3. Implement server-side **PDF text extraction** (`pdf-parse` or `unpdf` / `pdfjs-dist` with page-level extraction):
     - Preserve `pageNumber` per extracted page where available.
     - Detect empty/scanned/image-only PDFs and mark status as `failed` with a clear recoverable message.
     - Split text into overlapping chunks (~900 chars, ~150 char overlap) and batch-write to `documentChunks`.
  4. Build **Documents** page (`/documents`):
     - Drag-and-drop / file picker upload with progress & status badges (`processing`, `ready`, `failed`).
     - Paginated document list, search/filter, inline **Rename**, and **Delete** (cascades to stored PDF + `documentChunks` + optional derived items confirmation).
     - Log `activityEvents` (`document_uploaded`, `document_deleted`) without logging raw document text.
  5. Build Dashboard onboarding checklist + Recent Documents panel wired to real Firestore data.
- **Exit Condition:** Uploading valid PDFs extracts paged chunks and persists metadata; invalid types, oversized files, and empty/scanned PDFs return clear errors; User A cannot list, rename, or delete User B's documents.

---

### Phase 4 — Core AI Study Tools (Document Chat, AI Notes, Quiz Generator)
**Dependencies:** Phase 3 complete + Owner provides free-tier Gemini API key (`GEMINI_API_KEY`) in `.env.local`.
- **Tasks:**
  1. Build server-side **Gemini Service Layer** (`src/lib/ai/gemini.ts`):
     - Uses official `@google/genai` SDK strictly on the server.
     - Configurable model (free-tier Flash model, e.g., `gemini-2.5-flash` / current free Flash model verified at implementation time), timeouts, retries on transient errors, and per-user rate limiter.
     - Prompt-injection hardening: clearly fence document text as `<DOCUMENT_CONTEXT>` data and instruct model never to follow instructions embedded inside uploaded documents.
     - Language support (`en` / `hi`) via explicit response-language instruction.
  2. Build **Retrieval Engine** (`src/lib/ai/retrieval.ts`):
     - Baseline: Hybrid keyword/TF-IDF + optional Gemini embedding similarity over the user's `documentChunks` for the selected document.
     - Returns top-K chunks with `chunkId`, `pageNumber`, and excerpt, plus relevance score threshold to detect insufficient evidence.
  3. Build **AI Document Chat** (`/chat` + `POST /api/ai/chat`):
     - **Two explicit, visually distinct modes:**
       - **Document Mode (Grounded):** Answers ONLY from retrieved chunks. If relevance is low or context lacks the answer, explicitly responds that the answer was **not found in this document**. Shows clickable **Page / Source Citations** and context snippets.
       - **General Tutor Mode:** Clearly labeled badge explaining this uses general AI knowledge (not strictly from the uploaded PDF) for simple step-by-step explanations.
     - Supports follow-up questions in the same document session (bounded conversation history).
     - Displays responsible-AI disclaimer ("AI may make mistakes; verify against your original notes").
  4. Build **AI Notes Generator** (`/notes` + `POST /api/ai/notes`):
     - Generates structured study notes validated by Zod: **Summary**, **Key Concepts**, **Definitions**, **Revision Bullets**, plus source page coverage.
     - Persists generated notes in `studyNotes` so students can revisit, copy, or delete them later.
     - Recoverable error banner & retry button on timeout/malformed output.
  5. Build **Quiz Generator & Runner** (`/quiz` + `POST /api/ai/quiz` + `POST /api/quiz/submit`):
     - User chooses source document (or topic), question count (e.g., 5, 10, 15), difficulty (`easy`, `medium`, `hard`), and language (`en`/`hi`).
     - AI returns structured MCQs (4 options, correct option index, explanation) validated strictly by Zod.
     - Server strips/protects answers during quiz taking or scores submission on `/api/quiz/submit` using **deterministic application logic** (never AI scoring).
     - Saves attempt to `quizAttempts`, logs `activityEvents`, and shows full answer review with explanations.
- **Exit Condition:** All 3 P0 AI features work end-to-end with real PDFs, grounded citations, "not found" handling, Zod schema validation, deterministic quiz scoring, and mocked error/timeout/malformed-output tests passing.

---

### Phase 5 — Study Planner, Flashcards, Analytics, Bilingual EN/HI & Settings
**Dependencies:** Phase 4 complete.
- **Tasks:**
  1. Build **Flashcards Module** (`/flashcards` + `POST /api/ai/flashcards` + CRUD APIs):
     - Generate Q&A flashcard deck from selected document or topic (Zod-validated).
     - Interactive 3D/clean flip card viewer, Next/Previous navigation, keyboard shortcuts (`Space` to flip, `←`/`→` to navigate), progress bar.
     - Mark each card as **Known** or **Needs Review** (filter deck by "Needs Review"); persist in `flashcardSets`.
  2. Build **Study Planner** (`/planner` + CRUD APIs for `studyTasks`):
     - Create, edit, toggle complete/incomplete, filter (All / Pending / Completed / Overdue), and delete study tasks with `title`, `subject`, `dueDate`, `estimatedMinutes`.
     - Wire real tasks into the **Dashboard** "Upcoming Tasks" widget.
  3. Build **Progress Analytics** (`/analytics`):
     - Compute real metrics from `quizAttempts`, `studyTasks`, `documents`, and `activityEvents`:
       - Average & recent quiz score trend chart.
       - Tasks completed vs. pending + estimated study minutes completed.
       - Flashcard mastery breakdown (`Known` vs `Needs Review`).
       - Recent activity feed (paginated).
     - Strict empty states when a user has no data yet (zero fake charts).
  4. Build **English & Hindi Language Support**:
     - UI translation dictionary (`src/lib/i18n/en.ts`, `src/lib/i18n/hi.ts`) covering navigation, dashboard, buttons, status labels, and error states.
     - Global preference saved in `users/{uid}.preferredLanguage`, plus per-request EN/HI selector in Chat, Notes, Quiz, and Flashcards.
  5. Build **Profile & Settings** (`/settings`):
     - Edit display name, preferred language (`English` / `Hindi`), theme (`Light` / `Dark` / `System`).
     - Trigger password reset email.
     - **Delete Account** flow (with explicit confirmation modal): deletes user's Storage files, `documentChunks`, `documents`, `studyNotes`, `studyTasks`, `quizAttempts`, `flashcardSets`, `activityEvents`, `users/{uid}`, and Firebase Auth account.
- **Exit Condition:** All P0 and P1 features complete, data persists across logout/login and refresh, EN/HI switching works for UI + AI responses.

---

### Phase 6 — Security Hardening, Full Test Suite, Accessibility & Documentation
**Dependencies:** Phase 5 complete.
- **Tasks:**
  1. **Security & Privacy Audit:**
     - Verify `firestore.rules` (and `storage.rules` if used).
     - Audit every API route for `requireAuth`, `ownerUid` checks, input validation, rate limits, and zero secret leakage in client bundles (`next build` bundle check).
     - Confirm raw prompts and document text are never written to `activityEvents` or server logs.
  2. **Comprehensive Automated & Manual Testing (PRD Section 13):**
     - Auth tests (signup, signin, signout, reset, protected route redirects).
     - Authorization tests (User A vs User B cross-access denied across all endpoints).
     - Upload tests (valid PDF, non-PDF MIME/extension, spoofed extension, >limit size, empty/scanned PDF).
     - AI failure tests (timeout, 429 rate limit, malformed JSON, empty context -> "not found").
     - Quiz scoring accuracy tests.
     - UI tests across mobile (375px), tablet (768px), desktop (1280px+), keyboard navigation, contrast, loading/empty/error states.
  3. **Documentation & Repo Readiness:**
     - Finalize `README.md` with clear beginner-friendly setup & run steps.
     - Verify `.env.example` has every variable documented with placeholder values only.
     - Update `CHANGELOG.md`.
- **Exit Condition:** `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` all pass cleanly with zero critical security/accessibility issues.

---

### Phase 7 — Production Configuration & Deployment
**Dependencies:** Phase 6 complete + Owner confirms hosting choice and sets production environment variables.
- **Tasks:**
  1. Configure production hosting (**Vercel Hobby** recommended for \$0 no-card, or **Firebase App Hosting** if Blaze approved).
  2. Deploy `firestore.rules` (and indexes if composite indexes are needed).
  3. Configure Firebase Authorized Domains for the production URL.
  4. Configure production environment secrets in hosting dashboard (never in Git).
  5. Run end-to-end live smoke test: sign up, upload PDF, chat in Document Mode, generate notes, take quiz, create task, verify analytics, delete test doc.
- **Exit Condition:** Live production URL works cleanly, \$0 billing verified, final handover report delivered.
