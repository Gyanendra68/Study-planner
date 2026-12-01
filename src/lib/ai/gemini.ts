import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import { extractJsonFromModelText } from "./schemas";

const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const DEFAULT_TIMEOUT_MS = 25_000;

export class AiServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!key || key === "your_gemini_api_key") {
    return null;
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}

function mapGeminiError(error: unknown): AiServiceError {
  if (error instanceof AiServiceError) return error;

  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();

  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate")) {
    return new AiServiceError(
      "ai/rate-limited",
      "AI free-tier rate limit reached. Please wait a few seconds and try again.",
      429
    );
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new AiServiceError(
      "ai/timeout",
      "The AI request took too long to respond. Please try again.",
      504
    );
  }
  if (lower.includes("api key") || lower.includes("401") || lower.includes("403")) {
    return new AiServiceError(
      "ai/invalid-key",
      "Gemini API key was rejected. Please verify GEMINI_API_KEY in .env.local.",
      502
    );
  }

  return new AiServiceError(
    "ai/upstream-error",
    "AI service encountered a temporary error. Please retry.",
    502
  );
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new AiServiceError("ai/timeout", "AI request timed out.", 504));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateTextWithGemini(params: {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
}): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new AiServiceError(
      "ai/not-configured",
      "Gemini API key is not configured yet. Add GEMINI_API_KEY to .env.local and restart the server.",
      503
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  try {
    const response = await runWithTimeout(
      ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: params.temperature ?? 0.3,
        },
      }),
      params.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );

    const text = response.text?.trim() ?? "";
    if (!text) {
      throw new AiServiceError(
        "ai/empty-output",
        "AI returned an empty response. Please try again.",
        502
      );
    }
    return text;
  } catch (error) {
    throw mapGeminiError(error);
  }
}

export async function generateStructuredJsonWithGemini<T>(params: {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
}): Promise<T> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new AiServiceError(
      "ai/not-configured",
      "Gemini API key is not configured yet. Add GEMINI_API_KEY to .env.local and restart the server.",
      503
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await runWithTimeout(
        ai.models.generateContent({
          model: DEFAULT_MODEL,
          contents:
            attempt === 0
              ? params.userPrompt
              : `${params.userPrompt}\n\nIMPORTANT: Return ONLY strictly valid JSON matching the requested schema.`,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: "application/json",
            temperature: params.temperature ?? 0.25,
          },
        }),
        params.timeoutMs ?? DEFAULT_TIMEOUT_MS
      );

      const raw = response.text?.trim() ?? "";
      if (!raw) continue;

      const parsedJson = extractJsonFromModelText(raw);
      const validated = params.schema.safeParse(parsedJson);
      if (validated.success) {
        return validated.data;
      }
    } catch (error) {
      const mapped = mapGeminiError(error);
      if (mapped.code === "ai/rate-limited" || mapped.code === "ai/invalid-key" || mapped.code === "ai/timeout") {
        throw mapped;
      }
      // On JSON syntax error during first attempt, allow 1 retry
      if (attempt === 1) {
        throw new AiServiceError(
          "ai/malformed-output",
          "AI returned an unexpected format. Please retry.",
          502
        );
      }
    }
  }

  throw new AiServiceError(
    "ai/malformed-output",
    "AI could not produce valid structured output. Please try again.",
    502
  );
}
