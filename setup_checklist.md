# StudyPilot AI — Setup Checklist (Beginner Guide)

This checklist explains every account, key, and approval needed from you, in plain language. **You do not need to write any code**, and **you do not need a credit card** if we follow the recommended \$0 setup.

---

## Already Installed on Your PC (Verified)
- [x] **Node.js** (`v26.5.1`) — runs the web application locally.
- [x] **npm** (`11.17.0`) — installs project libraries.
- [x] **Git** (`2.55.0`) — tracks code history safely.

---

## Step 1: Confirmed Decisions (Approved by You)
- [x] **Storage & Hosting (Option A — \$0, NO credit card):** Firebase Spark plan (Auth + Firestore), local disk storage in dev + pluggable production storage (`Vercel Blob` or `Supabase Storage`, decided before deployment), and **Vercel Hobby** hosting.
- [x] **Maximum PDF Size:** **10 MB per PDF**, using direct client-to-storage upload in production so Vercel's 4.5 MB serverless body limit is never exceeded.
- [x] **Email Verification:** New users access the Dashboard right after sign-up, with a non-blocking **optional email verification reminder** banner.

---

## Step 2: Free Accounts & Keys Needed Later (Do NOT Create Yet Until Requested)
I will tell you the exact moment each key is needed so you don't get overwhelmed:

| Item | Needed Before | Cost & Card Required? | Plain-Language Instructions (When Ready) |
| :--- | :--- | :--- | :--- |
| **1. Firebase Project (Auth + Firestore)** | **Phase 2** | **\$0** (Spark Plan, **no card**) | Create a project at [console.firebase.google.com](https://console.firebase.google.com), turn on **Authentication -> Email/Password**, and create a **Cloud Firestore** database in Test/Production mode. Copy the web config values + 1 service account JSON key into `.env.local` (I will walk you through every click). |
| **2. Google Gemini API Key** | **Phase 4** | **\$0** (Free Tier, **no card**) | Go to [aistudio.google.com](https://aistudio.google.com), click **Get API key -> Create API key**, and paste it into `.env.local` as `GEMINI_API_KEY`. **Never enable billing** unless you choose to later. |
| **3. GitHub Account (Optional backup)** | **Phase 6/7** | **\$0** (Free, **no card**) | Needed only when backing up code to GitHub and connecting to Vercel for live deployment. |
| **4. Vercel Account (Live Deployment)** | **Phase 7** | **\$0** (Hobby Plan, **no card**) | Sign in at [vercel.com](https://vercel.com) with GitHub, import the repository, and paste your environment secrets into Vercel Settings. |

---

## Step 3: Environment Variables Reference (`.env.local`)
I will create a safe template file `.env.example` with placeholder names only, and make sure `.env.local` is ignored by Git so your keys can **never** be uploaded publicly.

Expected variables (placeholders only):
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `FIREBASE_ADMIN_PROJECT_ID` *(server-only)*
- `FIREBASE_ADMIN_CLIENT_EMAIL` *(server-only)*
- `FIREBASE_ADMIN_PRIVATE_KEY` *(server-only)*
- `GEMINI_API_KEY` *(server-only)*
- `STORAGE_PROVIDER` (`local` | `vercel-blob` | `firebase`)
- `BLOB_READ_WRITE_TOKEN` *(server-only, if using Vercel Blob in production)*
