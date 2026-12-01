import { z } from "zod";

export const generatedNotesSchema = z.object({
  summary: z.string().trim().min(20),
  keyConcepts: z
    .array(
      z.object({
        term: z.string().trim().min(1),
        definition: z.string().trim().min(3),
      })
    )
    .min(1)
    .max(12),
  revisionBullets: z.array(z.string().trim().min(3)).min(1).max(15),
  sourcePages: z.array(z.number().int().positive()).default([]),
});

export type GeneratedNotesPayload = z.infer<typeof generatedNotesSchema>;

export const generatedQuizSchema = z.object({
  questions: z
    .array(
      z.object({
        prompt: z.string().trim().min(5),
        options: z.tuple([
          z.string().trim().min(1),
          z.string().trim().min(1),
          z.string().trim().min(1),
          z.string().trim().min(1),
        ]),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().trim().min(5),
        pageRef: z.number().int().positive().nullable().optional(),
      })
    )
    .min(1)
    .max(20),
});

export type GeneratedQuizPayload = z.infer<typeof generatedQuizSchema>;

export const generatedFlashcardsSchema = z.object({
  title: z.string().trim().min(2).max(120),
  cards: z
    .array(
      z.object({
        question: z.string().trim().min(3),
        answer: z.string().trim().min(2),
      })
    )
    .min(1)
    .max(25),
});

export type GeneratedFlashcardsPayload = z.infer<typeof generatedFlashcardsSchema>;

export function extractJsonFromModelText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}
