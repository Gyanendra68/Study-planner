# StudyPilot AI — Deployment Guide (₹0 Free-Tier Setup)

This beginner-friendly guide walks you through publishing **StudyPilot AI** online using **free tiers (₹0, no credit card required)**.

---

## Before You Start (Verify Local Readiness)
- `.env.local` and `.local-storage/` are excluded by `.gitignore` and **must never** be pushed to GitHub.
- Confirm your local build & tests pass:
  ```bash
  npm run typecheck
  npm run lint
  npm test
  npm run build
  ```

---

## Step 1: Deploy Firestore Security Rules & Indexes (₹0 Spark Plan)
1. Log in to Firebase CLI on your computer:
   ```bash
   npx firebase-tools login
   ```
2. Link your Firebase project (`study-planner-ed851`) and deploy rules + indexes:
   ```bash
   npx firebase-tools use study-planner-ed851
   npx firebase-tools deploy --only firestore
   ```
   This activates `firestore.rules` (strict per-user isolation) and `firestore.indexes.json` (fast paginated queries).

---

## Step 2: Push Your Code to GitHub (Free Account, No Card)
1. Create a **Private** repository on [github.com](https://github.com) named `studypilot-ai`.
2. Double-check `git status` shows **no** `.env.local` or `.local-storage/` files.
3. Commit and push:
   ```bash
   git add .
   git commit -m "Ready StudyPilot AI v1.0 for deployment"
   git branch -M main
   git remote add origin https://github.com/<your-username>/studypilot-ai.git
   git push -u origin main
   ```

---

## Step 3: Deploy to Vercel Hobby (₹0, No Credit Card)
1. Sign in at [vercel.com](https://vercel.com) with GitHub (**Hobby** plan — personal/non-commercial, ₹0).
2. Click **Add New → Project** and import `studypilot-ai`.
3. Create a free **Vercel Blob** store (supports **10 MB direct PDF uploads** up to 1 GB free storage, no card):
   - In your Vercel project → **Storage** tab → **Create Database → Blob** → connect to your project.
   - Vercel automatically adds `BLOB_READ_WRITE_TOKEN` to your environment variables.
4. In Vercel **Project Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
   - `FIREBASE_ADMIN_PROJECT_ID`
   - `FIREBASE_ADMIN_CLIENT_EMAIL`
   - `FIREBASE_ADMIN_PRIVATE_KEY` *(keep `\n` line breaks intact)*
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` = `gemini-2.5-flash`
   - `STORAGE_PROVIDER` = `vercel-blob`
   - `MAX_PDF_SIZE_BYTES` = `10485760`
   - `NEXT_PUBLIC_APP_URL` = `https://<your-vercel-domain>.vercel.app`
5. Click **Deploy**.

---

## Step 4: Authorize Your Live Domain in Firebase
1. Open **Firebase Console → Build → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and paste `<your-vercel-domain>.vercel.app`.
   *(Without this step, sign-in on the live URL will be blocked by Firebase.)*

---

## Step 5: Live Production Smoke Test Checklist
1. Open `https://<your-vercel-domain>.vercel.app/api/health` — verify `{ "status": "ok" }` with `firebaseClient: true`, `firebaseAdmin: true`, `geminiAi: true`, `storageProvider: "vercel-blob"`, `vercelBlobTokenConfigured: true`.
2. Sign up with a new test student account and reach `/dashboard`.
3. Upload a sample PDF (test up to 10 MB) on `/documents` and confirm status reaches `ready`.
4. Ask a question in **Document Mode** on `/chat` (verify page citations) and ask an unrelated question (verify explicit *"not found"* response).
5. Generate **AI Notes**, take a **Quiz** (confirm accurate score), flip **Flashcards**, create/complete a **Study Planner** task, check **Analytics**, and verify data persists after Sign Out → Sign In.
