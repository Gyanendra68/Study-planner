# StudyPilot AI — System Architecture & Data Flow

## 1. Architectural Overview
StudyPilot AI uses a **unified Next.js (App Router) full-stack architecture** with TypeScript. Keeping the frontend UI and server-side API routes in one codebase avoids cross-origin complexity, keeps API secrets off the browser, and fits \$0 free-tier hosting.

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          CLIENT (Browser)                               │
│  Next.js App Router (React + TypeScript + Tailwind CSS)                 │
│  - Pages: Landing, Auth, Dashboard, Docs, Chat, Notes, Quiz, Flashcards │
│  - Firebase Client SDK (Auth session + ID token only)                   │
│  - NO Gemini keys, NO Admin SDK, NO raw prompt secrets                  │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │ HTTPS + Firebase ID Token (Bearer)      │ Auth Requests
                ▼                                         ▼
┌───────────────────────────────────────────┐   ┌─────────────────────────┐
│     NEXT.JS SERVER (API Routes / RSC)     │   │ Firebase Authentication │
│  1. Verify Firebase ID Token (Admin SDK)  │   │ (Email/Password, Reset) │
│  2. Enforce ownerUid == token.uid         │   └─────────────────────────┘
│  3. Validate payloads (Zod) & Rate Limit  │
│  4. PDF Extract + Chunk + Retrieval       │
│  5. Prompt-Injection Guarded Gemini Call  │
└───┬───────────────────┬───────────────┬───┘
    │                   │               │
    ▼                   ▼               ▼
┌──────────┐     ┌─────────────┐   ┌───────────────────────┐
│Cloud     │     │ File Storage│   │ Google Gemini API     │
│Firestore │     │ (Pluggable) │   │ (Server-side only)    │
│- users   │     │ - Local Dev │   │ - Flash (Chat/Notes/  │
│- docs    │     │ - Vercel    │   │   Quiz/Flashcards)    │
│- chunks  │     │   Blob OR   │   │ - Embeddings (opt.)   │
│- tasks   │     │ - Firebase  │   └───────────────────────┘
│- quizzes │     │   Storage   │
└──────────┘     └─────────────┘
```

---

## 2. Layer-by-Layer Architecture

### 2.1 Frontend Layer (Next.js App Router + Tailwind CSS)
- **Routing:**
  - Public routes: `/`, `/sign-in`, `/sign-up`, `/reset-password`.
  - Protected workspace routes: `/dashboard`, `/documents`, `/chat`, `/notes`, `/quiz`, `/flashcards`, `/planner`, `/analytics`, `/settings`.
- **UI Architecture:**
  - Reusable design primitives (`Button`, `Card`, `Badge`, `Modal`, `EmptyState`, `ErrorAlert`, `Skeleton`).
  - Theme Provider supporting **Light** and **Dark** themes (`localStorage` + user profile sync).
  - Bilingual I18n Provider supporting **English (`en`)** and **Hindi (`hi`)** UI labels + per-request AI output language toggle.
- **Auth Guarding:**
  - Client checks auth state for UX redirects; **every sensitive read/write goes through verified server routes or strict Firestore security rules** so client-side bypass is impossible.

### 2.2 Server-Side API Layer (`src/app/api/...`)
Every private API route follows a uniform middleware pattern:
1. **Authenticate:** Extract `Authorization: Bearer <idToken>` and verify via `firebase-admin` `verifyIdToken()`. Return `401` if invalid/missing.
2. **Authorize:** Check resource `ownerUid === uid`. Return `403` if mismatched.
3. **Validate:** Parse input JSON / FormData using **Zod** schemas. Return `400` on invalid input.
4. **Rate-Limit:** Enforce per-user sliding-window request limits on expensive AI and upload routes (`429` with clear retry message).
5. **Execute & Log Safely:** Generate a `requestId`, log only `{ requestId, route, uidHash/uid, status, durationMs, errorCategory }` — **never** log API keys, raw prompts, or PDF text.

### 2.3 PDF Processing & Retrieval Pipeline (Supports up to 10 MB)
Because Vercel Hobby serverless functions enforce a **4.5 MB** HTTP request body limit, StudyPilot AI uses a **two-step direct upload + async/triggered processing pattern** so 10 MB PDFs never fail on serverless body limits:
1. **Upload Authorization & Direct Transfer:**
   - Client requests an upload ticket (`POST /api/documents/upload-url`) with `{ fileName, sizeBytes, mimeType }` (verifies Firebase ID token, `.pdf` extension, `application/pdf` MIME, `<= 10 MB`, and per-user document quota).
   - **Local Dev (`LocalStorageProvider`):** Client uploads directly to a local Next.js dev route (`POST /api/documents/local-upload`, no 4.5 MB Vercel proxy limit locally) which writes to `./.local-storage/uploads`.
   - **Production (`VercelBlobStorageProvider` / `SupabaseStorageProvider`):** Client uploads the 10 MB PDF **directly from browser to storage** using a short-lived signed/client upload token (bypassing Vercel's 4.5 MB function payload cap; both Vercel Blob up to 512 MB cached / 5 TB max and Supabase Storage support 10 MB uploads on free tier).
2. **Server-Side Verification & Extraction (`POST /api/documents/[id]/process`):**
   - Server fetches the uploaded PDF from the `StorageProvider`, validates the `%PDF-` magic header bytes, and extracts text page-by-page using a Node.js PDF parser (`pdfjs-dist` / `pdf-parse`) preserving `pageNumber`.
   - If total extracted characters < minimum threshold (e.g., < 50 meaningful characters), mark `status = "failed"` with user-friendly message: *"No readable text found. This PDF may be scanned or image-only (OCR is not supported in v1)."*
3. **Chunking:**
   - Normalize whitespace; split each page into ~900-character chunks with ~150-character overlap while retaining `pageNumber` and `chunkIndex`.
   - Store chunks in Firestore `documentChunks` collection (and mark document `status = "ready"`).
4. **Retrieval (Baseline + Enhanced):**
   - **Stage 1 (Baseline):** Score chunks for the selected `documentId` using normalized keyword + phrase overlap (BM25-lite) to ensure zero extra API latency/quota cost.
   - **Stage 2 (Semantic Upgrade):** Optionally compute Gemini text embeddings (`text-embedding` model on free tier) for chunks at upload time and query time, combining cosine similarity + keyword score for hybrid retrieval.
   - **Evidence Threshold:** If the top retrieved chunk score falls below the minimum confidence threshold, **do not guess** — return an explicit *"Not found in this document"* response in Document Mode.

### 2.4 AI Service Layer (`src/lib/ai/`)
- **Strict Grounding & Prompt-Injection Defense:**
  - System instruction explicitly separates **instructions** from `<DOCUMENT_CONTEXT>` data and forbids executing commands found inside PDFs.
  - **Document Mode:** Instructed to cite `[Page X]` from provided chunks ONLY, and say `"I could not find this information in the uploaded document."` if unsupported.
  - **General Tutor Mode:** Clearly tagged in the UI as general AI explanation (not derived from the user's PDF).
- **Structured Outputs (Notes, Quiz, Flashcards):**
  - Use Gemini JSON response schema + server-side **Zod validation** + 1 automatic repair/retry on malformed JSON before returning a recoverable error.
- **Deterministic Quiz Scoring:**
  - AI generates `questions` with `correctIndex` and `explanation`.
  - When submitting a quiz, the server compares `submittedAnswers` against the stored/verified `correctIndex` in **TypeScript application code** — never asking the AI to grade or compute scores.

---

## 3. Core Data Flows

### Flow A: Document Upload & Extraction
```text
User selects PDF -> POST /api/documents/upload (with Bearer ID Token)
  -> Verify token & file checks (MIME, %PDF-, size)
  -> Save PDF via StorageProvider -> Create documents/{docId} (status: "processing")
  -> Extract text per page -> Split into chunks with pageNumber
  -> Batch write to documentChunks -> Update documents/{docId} (status: "ready", pageCount)
  -> Write activityEvents (type: "document_uploaded")
  -> Return document metadata to UI
```

### Flow B: AI Document Chat (Grounded Q&A)
```text
User asks question in Chat -> POST /api/ai/chat (documentId, question, mode, language)
  -> Verify token & document ownership (ownerUid == uid)
  -> If mode == "document":
       Retrieve top-K chunks from documentChunks for documentId
       If no relevant chunks meet threshold -> return explicit "Not found in this document"
       Call Gemini with question + top-K chunks + strict grounding system prompt + language
     Else (mode == "tutor"):
       Call Gemini with step-by-step tutor prompt + language + clear "General AI" flag
  -> Return { answer, mode, citations: [{ pageNumber, excerpt }], disclaimer }
```

### Flow C: Quiz Generation & Deterministic Scoring
```text
User picks document/topic, count, difficulty, language -> POST /api/ai/quiz
  -> Verify token & ownership -> Retrieve representative chunks from document
  -> Call Gemini (JSON mode) -> Validate array of MCQs with Zod (4 options, 1 correctIndex, explanation)
  -> Save quiz session (with correctIndex) or return questions without leaking answers until submit
User submits answers -> POST /api/quiz/submit
  -> Server scores answers deterministically (score / total)
  -> Persist to quizAttempts -> Write activityEvents ("quiz_completed")
  -> Return { score, total, percentage, review: [{ correctIndex, userChoice, isCorrect, explanation }] }
```

---

## 4. Verified Free-Tier Provider Check & PRD Conflict Resolution

Per PRD Sections 8 & 16, current provider terms were verified before finalizing the stack:

| Service | PRD Suggestion | Verified Current Free Tier (2026) | Conflict / Recommendation |
| :--- | :--- | :--- | :--- |
| **Firebase Auth** | Firebase Authentication | **Free (Spark Plan, no card):** 50,000 MAUs for Email/Password. | **Use as planned (\$0, no card).** |
| **Cloud Firestore** | Cloud Firestore | **Free (Spark Plan, no card):** 1 GiB storage, 50k reads/day, 20k writes/day, 20k deletes/day. | **Use as planned (\$0, no card).** |
| **Firebase Storage** | Firebase Storage | **Blaze Plan Required (effective Feb 3, 2026):** Cannot create/access buckets on Spark without linking a billing card (5 GB remains free on Blaze). | **CONFLICT with strictly no-card \$0 MVP.** Recommend **Option A:** Local disk in dev + **Vercel Blob (1 GB free, no card)** or **Supabase Storage (1 GB free, no card)** behind a `StorageProvider` interface. Switchable to Firebase Storage if owner approves Blaze. |
| **Google Gemini API** | Gemini API (AI Studio) | **Free Tier (no card):** Flash / Flash-Lite & embedding models free with RPM/TPM/RPD rate limits. *Note: free-tier inputs may be used by Google to improve products.* | **Use as planned (\$0, no card).** Display clear notice advising students not to upload confidential/sensitive personal documents. |
| **Hosting** | Vercel or Firebase App Hosting | **Vercel Hobby:** \$0 (no card), 100 GB bandwidth, 1M function invocations, non-commercial personal use, **4.5 MB** serverless upload payload cap. **Firebase App Hosting:** Requires **Blaze plan** (card required; 10 GiB origin bandwidth free). | **Recommend Vercel Hobby** for \$0 no-card prototype (with 4 MB PDF limit), or Firebase App Hosting only if owner approves Blaze. |

---

## 5. Planned Project Directory Structure

```text
study-planner/
├── .env.example
├── .env.local                  # Local secrets (gitignored)
├── firestore.rules             # Firestore user-isolation rules
├── firestore.indexes.json      # Composite indexes
├── next.config.ts
├── package.json
├── README.md
├── CHANGELOG.md
├── src/
│   ├── app/                    # Next.js App Router pages & API routes
│   │   ├── (auth)/             # sign-in, sign-up, reset-password
│   │   ├── (app)/              # dashboard, documents, chat, notes, quiz, flashcards, planner, analytics, settings
│   │   ├── api/                # Protected server routes (documents, ai/*, quiz, tasks, flashcards, account)
│   │   └── page.tsx            # Public Landing page
│   ├── components/
│   │   ├── ui/                 # Reusable accessible UI components
│   │   ├── layout/             # Sidebar, MobileNav, ThemeToggle, LanguageSwitcher
│   │   └── features/           # Feature-specific client views
│   ├── lib/
│   │   ├── ai/                 # Gemini client, prompts, Zod schemas, retrieval
│   │   ├── auth/               # Server ID token verification & client auth context
│   │   ├── firebase/           # client.ts & admin.ts
│   │   ├── i18n/               # en.ts & hi.ts translations
│   │   ├── pdf/                # PDF validation, text extraction, chunking
│   │   ├── rate-limit/         # Per-user request throttling
│   │   └── storage/            # StorageProvider abstraction (local / blob / firebase)
│   └── types/                  # Shared TypeScript interfaces
└── tests/                      # Unit, API, security isolation, and UI tests
```
