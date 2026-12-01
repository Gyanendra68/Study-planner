# StudyPilot AI — Database Design (Cloud Firestore)

## 1. Design Principles
1. **Strict Multi-Tenant Isolation:** Every user-owned document contains `ownerUid: string` (equal to Firebase Auth `uid`) so Firestore rules and server routes can enforce ownership in O(1).
2. **Privacy by Minimization:** Do **not** store raw AI prompts, system instructions, or full document bodies inside analytics/activity logs (`activityEvents`).
3. **Pagination & Query Efficiency:** Every list query filters by `ownerUid`, orders by `createdAt` (or `dueDate`), and uses `limit` + cursor pagination to stay well within Firestore's 50,000 reads/day free quota.
4. **Cascade Deletion Support:** Deleting a document removes its binary file, all `documentChunks`, and optionally linked `studyNotes`; deleting an account purges all user collections.

---

## 2. Collections & Schemas

### 2.1 `users` (Document ID: `{uid}`)
Stores user profile and preferences.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `uid` | `string` | Yes | Firebase Auth UID (matches doc ID) |
| `displayName` | `string` | Yes | User's display name (1–80 chars) |
| `email` | `string` | Yes | User's email address |
| `preferredLanguage` | `"en" \| "hi"` | Yes | Default UI & AI response language (`"en"` default) |
| `theme` | `"light" \| "dark" \| "system"` | Yes | UI theme preference |
| `onboardingCompleted` | `boolean` | Yes | Tracks first-time checklist completion |
| `createdAt` | `Timestamp` | Yes | Account creation timestamp |
| `updatedAt` | `Timestamp` | Yes | Last profile update timestamp |

---

### 2.2 `documents` (Document ID: `{documentId}`)
Stores uploaded PDF metadata and processing status.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `documentId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `fileName` | `string` | Yes | Display name (editable via Rename, sanitized) |
| `originalFileName` | `string` | Yes | Original uploaded filename (sanitized) |
| `storageProvider` | `"local" \| "vercel-blob" \| "firebase"` | Yes | Where raw binary is stored |
| `storagePath` | `string` | Yes | Relative key/URL path in storage provider |
| `mimeType` | `"application/pdf"` | Yes | Verified MIME type |
| `sizeBytes` | `number` | Yes | File size in bytes |
| `status` | `"uploading" \| "processing" \| "ready" \| "failed"` | Yes | Extraction pipeline status |
| `errorMessage` | `string \| null` | No | Friendly reason if `status === "failed"` |
| `pageCount` | `number` | Yes | Total pages detected (0 if failed) |
| `chunkCount` | `number` | Yes | Number of extracted text chunks |
| `createdAt` | `Timestamp` | Yes | Upload timestamp |
| `updatedAt` | `Timestamp` | Yes | Last modified timestamp |

---

### 2.3 `documentChunks` (Document ID: `{chunkId}`)
Stores extracted text segments for grounded Q&A, Notes, Quiz, and Flashcards.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `chunkId` | `string` | Yes | Unique chunk ID |
| `documentId` | `string` | Yes | Parent `documents` ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `pageNumber` | `number \| null` | Yes | 1-based page number when supported by extraction |
| `chunkIndex` | `number` | Yes | Sequential index within document |
| `text` | `string` | Yes | Extracted text (~900 chars max) |
| `charCount` | `number` | Yes | Character length of `text` |
| `embedding` | `number[] \| null` | No | Optional vector embedding (added when vector search enabled) |
| `createdAt` | `Timestamp` | Yes | Extraction timestamp |

*Storage budget note:* A 50-page text PDF (~120k chars) yields ~140 chunks (~150 KB in Firestore). Hundreds of PDFs fit comfortably inside Firestore's 1 GiB free quota.

---

### 2.4 `studyNotes` (Document ID: `{noteId}`)
Persists AI-generated study notes so users don't lose notes on page refresh (PRD FR-07).
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `noteId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `documentId` | `string` | Yes | Source document ID |
| `documentName` | `string` | Yes | Snapshot of document name |
| `language` | `"en" \| "hi"` | Yes | Language of generated notes |
| `summary` | `string` | Yes | Concise overview paragraph(s) |
| `keyConcepts` | `Array<{ term: string; explanation: string }>` | Yes | Key concepts & definitions |
| `revisionBullets` | `string[]` | Yes | Quick revision bullet points |
| `sourcePages` | `number[]` | No | Page numbers referenced |
| `createdAt` | `Timestamp` | Yes | Generation timestamp |

---

### 2.5 `studyTasks` (Document ID: `{taskId}`)
Stores planner tasks for the Study Planner and Dashboard.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `taskId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `title` | `string` | Yes | Task title (e.g., "Revise Thermodynamics Ch. 3") |
| `subject` | `string` | Yes | Subject / course name |
| `dueDate` | `string` | Yes | ISO date (`YYYY-MM-DD`) |
| `estimatedMinutes` | `number` | Yes | Estimated study duration (5–600 mins) |
| `completed` | `boolean` | Yes | Completion flag |
| `completedAt` | `Timestamp \| null` | No | Timestamp when marked complete |
| `createdAt` | `Timestamp` | Yes | Creation timestamp |

---

### 2.6 `quizAttempts` (Document ID: `{attemptId}`)
Stores generated quizzes and graded results.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `attemptId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `documentId` | `string \| null` | No | Source document ID (null if topic-based) |
| `topic` | `string` | Yes | Document name or custom topic |
| `difficulty` | `"easy" \| "medium" \| "hard"` | Yes | Requested difficulty |
| `language` | `"en" \| "hi"` | Yes | Quiz language |
| `status` | `"in_progress" \| "completed"` | Yes | Prevents answer tampering before submission |
| `questions` | `Array<{ id: string; prompt: string; options: [string,string,string,string]; correctIndex: number; explanation: string; pageRef?: number }>` | Yes | Generated MCQs |
| `answers` | `Record<string, number>` | Yes | Map of `questionId -> selectedIndex` (empty until submitted) |
| `score` | `number` | Yes | Server-computed correct count |
| `total` | `number` | Yes | Total questions |
| `createdAt` | `Timestamp` | Yes | Quiz creation timestamp |
| `submittedAt` | `Timestamp \| null` | No | Submission timestamp |

*Security note:* While `status === "in_progress"`, the server API returns questions **without** `correctIndex` or `explanation` to the browser, and reveals them only after `POST /api/quiz/submit` grades the attempt.

---

### 2.7 `flashcardSets` (Document ID: `{setId}`)
Stores generated flashcard decks and mastery state.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `setId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `documentId` | `string \| null` | No | Source document ID |
| `title` | `string` | Yes | Deck title |
| `language` | `"en" \| "hi"` | Yes | Deck language |
| `cards` | `Array<{ id: string; question: string; answer: string; status: "new" \| "known" \| "needs_review" }>` | Yes | Flashcards & review status |
| `createdAt` | `Timestamp` | Yes | Creation timestamp |
| `updatedAt` | `Timestamp` | Yes | Last review update |

---

### 2.8 `activityEvents` (Document ID: `{eventId}`)
Stores lightweight study activity events for Dashboard & Analytics.
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `eventId` | `string` | Yes | Unique ID |
| `ownerUid` | `string` | Yes | Owner's Firebase Auth UID |
| `eventType` | `"document_uploaded" \| "notes_generated" \| "quiz_completed" \| "flashcards_generated" \| "task_completed" \| "chat_asked"` | Yes | Event category |
| `referenceId` | `string` | Yes | ID of related document/quiz/task |
| `label` | `string` | Yes | Safe short label (e.g., document title, NOT prompt text) |
| `metadata` | `{ score?: number; total?: number; minutes?: number }` | No | Numeric summary metrics only |
| `createdAt` | `Timestamp` | Yes | Event timestamp |

---

## 3. Required Composite Indexes (`firestore.indexes.json`)
To keep queries fast and predictable:
- `documents`: `(ownerUid ASC, createdAt DESC)`
- `documentChunks`: `(documentId ASC, ownerUid ASC, chunkIndex ASC)`
- `studyNotes`: `(ownerUid ASC, createdAt DESC)`
- `studyTasks`: `(ownerUid ASC, completed ASC, dueDate ASC)` and `(ownerUid ASC, createdAt DESC)`
- `quizAttempts`: `(ownerUid ASC, status ASC, createdAt DESC)`
- `flashcardSets`: `(ownerUid ASC, createdAt DESC)`
- `activityEvents`: `(ownerUid ASC, createdAt DESC)`

---

## 4. Security Rules Strategy (`firestore.rules`)
- Default deny all (`allow read, write: if false;`).
- `users/{userId}`: `allow read, create, update, delete: if request.auth != null && request.auth.uid == userId;`
- All other collections (`documents`, `documentChunks`, `studyNotes`, `studyTasks`, `quizAttempts`, `flashcardSets`, `activityEvents`):
  - `read, delete`: `request.auth != null && resource.data.ownerUid == request.auth.uid`
  - `create`: `request.auth != null && request.resource.data.ownerUid == request.auth.uid`
  - `update`: `request.auth != null && resource.data.ownerUid == request.auth.uid && request.resource.data.ownerUid == request.auth.uid` (prevents transferring ownership).
- *Note:* In our architecture, sensitive mutations (PDF upload, AI generation, quiz grading) also run through Next.js API routes using the Firebase Admin SDK after verifying the user's Firebase ID token. Firestore rules act as a **defense-in-depth** boundary so direct client SDK access can never leak cross-user data.
