# StudyPilot AI

**Learn Smarter. Study Faster. Achieve More.**

StudyPilot AI is a responsive, AI-powered study companion for college and university students. It turns uploaded study PDFs and syllabi into grounded Q&A, revision notes, practice quizzes, flashcards, and a trackable study planner—while clearly separating answers grounded in your documents from general AI explanations.

## Architecture & Tech Stack
- **Frontend & Server Routes:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Authentication & Database (Phase 2+):** Firebase Authentication + Cloud Firestore (Spark \$0 free tier)
- **File Storage (Phase 3+):** Pluggable `StorageProvider` (`local` during development; Vercel Blob / Supabase Storage for production, supporting up to **10 MB** PDFs)
- **AI Engine (Phase 4+):** Google Gemini API via server-only API routes

## Prerequisites
- **Node.js** 20+ (verified on `v26.5.1`)
- **npm** 10+ (verified on `11.17.0`)

## Local Setup
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Environment variables:**
   Copy `.env.example` to `.env.local` (never commit `.env.local`):
   ```bash
   cp .env.example .env.local
   ```
   *(Phase 1 runs completely locally without any cloud keys. Firebase and Gemini keys will be added in Phases 2 and 4.)*
3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts
- `npm run dev` — Start local development server
- `npm run build` — Build production bundle
- `npm run start` — Start production server
- `npm run lint` — Run ESLint checks
- `npm run typecheck` — Run TypeScript compiler checks (`tsc --noEmit`)
- `npm run test` — Run unit and component tests with Vitest

## Project Planning Docs
- [Implementation Plan](./implementation_plan.md)
- [System Architecture](./architecture.md)
- [Database Design](./database_design.md)
- [Setup Checklist](./setup_checklist.md)
- [Risk Register](./risk_register.md)
