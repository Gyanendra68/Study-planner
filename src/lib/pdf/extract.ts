import "server-only";
import { extractText } from "unpdf";

export interface ExtractedPdfResult {
  pageCount: number;
  pages: string[];
  totalChars: number;
}

export class PdfExtractionError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function extractPdfPages(buffer: Buffer): Promise<ExtractedPdfResult> {
  let result: { totalPages: number; text: string[] };
  try {
    const extracted = await extractText(new Uint8Array(buffer), { mergePages: false });
    result = {
      totalPages: extracted.totalPages,
      text: Array.isArray(extracted.text) ? extracted.text : [String(extracted.text ?? "")],
    };
  } catch {
    throw new PdfExtractionError(
      "pdf/parse-failed",
      "Could not read this PDF. It may be corrupted, encrypted, or password-protected."
    );
  }

  const meaningfulLength = result.text
    .join("")
    .replace(/\s+/g, "")
    .length;

  if (meaningfulLength < 30) {
    throw new PdfExtractionError(
      "pdf/no-readable-text",
      "No readable text was found in this PDF. It appears to be scanned or image-only (OCR is not supported in v1)."
    );
  }

  return {
    pageCount: result.totalPages || result.text.length,
    pages: result.text,
    totalChars: meaningfulLength,
  };
}
