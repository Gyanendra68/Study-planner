export type LanguageCode = "en" | "hi";

export type ThemePreference = "light" | "dark" | "system";

export type DocumentStatus = "uploading" | "processing" | "ready" | "failed";

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  preferredLanguage: LanguageCode;
  theme: ThemePreference;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudyDocument {
  documentId: string;
  ownerUid: string;
  fileName: string;
  originalFileName: string;
  storageProvider: "local" | "vercel-blob" | "supabase" | "firebase";
  storagePath: string;
  mimeType: "application/pdf";
  sizeBytes: number;
  status: DocumentStatus;
  errorMessage?: string | null;
  pageCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunk {
  chunkId: string;
  documentId: string;
  ownerUid: string;
  pageNumber: number | null;
  chunkIndex: number;
  text: string;
  charCount: number;
  createdAt: string;
}

export interface StudyNote {
  noteId: string;
  ownerUid: string;
  documentId: string;
  documentName: string;
  language: LanguageCode;
  summary: string;
  keyConcepts: Array<{ term: string; definition: string }>;
  revisionBullets: string[];
  sourcePages: number[];
  createdAt: string;
}

export interface StudyTask {
  taskId: string;
  ownerUid: string;
  title: string;
  subject: string;
  dueDate: string;
  estimatedMinutes: number;
  completed: boolean;
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex?: number;
  explanation?: string;
  pageRef?: number;
}

export interface QuizAttempt {
  attemptId: string;
  ownerUid: string;
  documentId: string | null;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  language: LanguageCode;
  status: "in_progress" | "completed";
  questions: QuizQuestion[];
  answers: Record<string, number>;
  score: number;
  total: number;
  createdAt: string;
  submittedAt?: string | null;
}

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
  status: "new" | "known" | "needs_review";
}

export interface FlashcardSet {
  setId: string;
  ownerUid: string;
  documentId: string | null;
  title: string;
  language: LanguageCode;
  cards: FlashcardItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEvent {
  eventId: string;
  ownerUid: string;
  eventType:
    | "document_uploaded"
    | "notes_generated"
    | "quiz_completed"
    | "flashcards_generated"
    | "task_completed"
    | "chat_asked";
  referenceId: string;
  label: string;
  createdAt: string;
}
