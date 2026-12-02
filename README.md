# StudyPilot AI

**Learn Smarter. Study Faster. Achieve More.**

StudyPilot AI is a responsive, bilingual (English & Hindi) AI-powered study companion for college and university students. It turns uploaded PDFs and syllabi into grounded Q&A with page citations, structured revision notes, MCQ quizzes, active-recall flashcards, and a trackable study planner—while clearly separating answers grounded in uploaded material from general AI explanations.

---

## Implemented Features
- **Authentication & Isolation:** Firebase Email/Password sign-up, sign-in, sign-out, password reset, optional email-verification reminder, protected app routes, and per-user `firestore.rules` + server ID token verification.
- **Document Library (up to 10 MB PDFs):** Drag-and-drop PDF upload, `.pdf` / MIME / `%PDF-` signature validation, page-aware text extraction (`unpdf`), overlapping chunking, search, pagination, inline rename, and cascade delete.
- **AI Document Chat:** Distinct **Document Mode (Cited)** (answers strictly from retrieved chunks with page citations and explicit *"not found"* responses) and **General Tutor Mode**, with per-request English/Hindi switching.
- **AI Notes:** Structured summary, key concepts & definitions, revision bullets, copy-to-clipboard, and saved notes history.
- **Quiz Generator:** Custom length & difficulty MCQs, hidden answers until submit, deterministic server-side scoring, detailed explanations, and attempt history.
- **Flashcards:** Flip Q&A decks with keyboard shortcuts (`Space`, `←`, `→`), *Known* / *Needs Review* status persistence, and filter view.
- **Study Planner & Analytics:** Subject/due-date/estimated-minute task tracking, overdue badges, and real progress charts backed strictly by persisted Firestore records.
- **Settings & Privacy:** Display name, Light/Dark/System theme, English/Hindi UI & AI language preferences, and full cascade account deletion.

---

## Tech Stack (₹0 Spark-Tier Prototype Architecture)
- **Web App & Server Routes:** Next.js 16 (App Router) + TypeScript + Tailwind CSS v4
- **Auth & Database:** Firebase Authentication + Cloud Firestore (Spark free tier)
- **File Storage:** Pluggable `StorageProvider` (`local` during development; ready for Vercel Blob / Supabase Storage in Phase 7 deployment)
- **PDF Extraction:** `unpdf` (serverless-safe, page-aware)
- **AI Engine:** Google Gemini API (`@google/genai`) strictly server-side
- **Testing:** Vitest + Testing Library

---

## Local Setup & Run Guide

### 1. Prerequisites
- **Node.js** 20+ (verified on `v26.5.1`)
- **npm** 10+ (verified on `11.17.0`)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure `.env.local`
Copy `.env.example` to `.env.local` (never commit `.env.local`) and fill in:
- Firebase Web App config (`NEXT_PUBLIC_FIREBASE_*`)
- Firebase Admin Service Account (`FIREBASE_ADMIN_*`)
- Google Gemini API key (`GEMINI_API_KEY`)

### 4. Start Local Development Server (Port 3001)
```bash
npm run dev
```
Open [http://localhost:3001](http://localhost:3001).

### 5. Deploy Firestore Rules & Indexes (Optional / Before Production)
```bash
npx firebase-tools deploy --only firestore:rules,firestore:indexes
```

---

## Verification Commands
- `npm run typecheck` — TypeScript strict check (`tsc --noEmit`)
- `npm run lint` — ESLint check
- `npm test` — Full Vitest suite (auth, isolation, uploads, AI grounding/errors, deterministic scoring, tasks, flashcards, analytics, secret hygiene)
- `npm run build` — Production build (`next build --webpack`)
- `npm run start` — Serve production build on port `3001`

---

## Planning & Architecture Docs
- [Implementation Plan](./implementation_plan.md)
- [System Architecture](./architecture.md)
- [Database Design](./database_design.md)
- [Setup Checklist](./setup_checklist.md)
- [Risk Register](./risk_register.md)
- [Changelog](./CHANGELOG.md)
