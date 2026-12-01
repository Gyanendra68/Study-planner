import type { DocumentChunk } from "@/types/study";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
  "how", "in", "is", "it", "its", "of", "on", "or", "that", "the", "this", "to",
  "was", "were", "what", "when", "where", "which", "who", "why", "will", "with",
  "can", "could", "would", "should", "explain", "describe", "define", "tell",
  "me", "about", "please", "क्या", "है", "हैं", "और", "का", "के", "की", "में", "से",
  "को", "पर", "एक", "यह", "वह", "कैसे", "क्यों", "बताएं", "समझाएं",
]);

export interface ScoredChunk extends DocumentChunk {
  score: number;
}

export interface RetrievalResult {
  chunks: ScoredChunk[];
  hasSufficientEvidence: boolean;
}

export function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function retrieveRelevantChunks(
  query: string,
  chunks: DocumentChunk[],
  options: { topK?: number; minScore?: number } = {}
): RetrievalResult {
  const topK = options.topK ?? 6;
  const minScore = options.minScore ?? 0.12;
  const terms = Array.from(new Set(tokenizeQuery(query)));

  if (terms.length === 0 || chunks.length === 0) {
    return { chunks: [], hasSufficientEvidence: false };
  }

  const normalizedQuery = query.toLowerCase().trim();

  const scored: ScoredChunk[] = chunks.map((chunk) => {
    const lowerText = chunk.text.toLowerCase();
    let matchedTerms = 0;
    let termFrequencyBoost = 0;

    for (const term of terms) {
      if (lowerText.includes(term)) {
        matchedTerms += 1;
        const occurrences = lowerText.split(term).length - 1;
        termFrequencyBoost += Math.min(occurrences, 4) * 0.08;
      }
    }

    const termCoverage = matchedTerms / terms.length;
    const phraseBonus = normalizedQuery.length >= 8 && lowerText.includes(normalizedQuery) ? 0.35 : 0;
    const score = Number((termCoverage * 0.75 + termFrequencyBoost + phraseBonus).toFixed(4));

    return { ...chunk, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex);
  const topChunks = scored.filter((c) => c.score >= minScore).slice(0, topK);

  return {
    chunks: topChunks,
    hasSufficientEvidence: topChunks.length > 0 && topChunks[0].score >= minScore,
  };
}

export function selectRepresentativeChunks(
  chunks: DocumentChunk[],
  maxTotalChars = 14000
): DocumentChunk[] {
  if (chunks.length === 0) return [];
  const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);

  const selected: DocumentChunk[] = [];
  let totalChars = 0;

  // Step evenly across the document so large PDFs stay bounded while covering start, middle, and end
  const approxChunksNeeded = Math.max(1, Math.floor(maxTotalChars / 850));
  const step = Math.max(1, Math.floor(sorted.length / approxChunksNeeded));

  for (let i = 0; i < sorted.length; i += step) {
    const chunk = sorted[i];
    if (totalChars + chunk.text.length > maxTotalChars && selected.length > 0) break;
    selected.push(chunk);
    totalChars += chunk.text.length;
  }

  return selected;
}
