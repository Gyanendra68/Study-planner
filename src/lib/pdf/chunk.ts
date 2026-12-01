export interface TextChunkInput {
  pageNumber: number | null;
  chunkIndex: number;
  text: string;
  charCount: number;
}

export interface ChunkOptions {
  maxChars?: number;
  overlapChars?: number;
}

export function normalizePageText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkPagedText(
  pages: string[],
  options: ChunkOptions = {}
): TextChunkInput[] {
  const maxChars = options.maxChars ?? 900;
  const overlapChars = options.overlapChars ?? 150;
  const chunks: TextChunkInput[] = [];
  let chunkIndex = 0;

  for (let i = 0; i < pages.length; i++) {
    const pageNumber = i + 1;
    const text = normalizePageText(pages[i] ?? "");
    if (!text) continue;

    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + maxChars, text.length);

      if (end < text.length) {
        const boundary = Math.max(
          text.lastIndexOf(". ", end),
          text.lastIndexOf("\n", end),
          text.lastIndexOf(" ", end)
        );
        if (boundary > start + Math.floor(maxChars * 0.5)) {
          end = boundary + 1;
        }
      }

      const slice = text.slice(start, end).trim();
      if (slice.length > 0) {
        chunks.push({
          pageNumber,
          chunkIndex,
          text: slice,
          charCount: slice.length,
        });
        chunkIndex += 1;
      }

      if (end >= text.length) break;
      const nextStart = Math.max(start + 1, end - overlapChars);
      start = nextStart;
    }
  }

  return chunks;
}
