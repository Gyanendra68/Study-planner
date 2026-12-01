export const MAX_PDF_SIZE_BYTES = Number(process.env.MAX_PDF_SIZE_BYTES ?? 10 * 1024 * 1024);
export const MAX_DOCUMENTS_PER_USER = 25;

export class PdfValidationError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function sanitizeDisplayFileName(rawName: string): string {
  const base = rawName
    .replace(/[/\\?%*:|"<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!base) return "Untitled.pdf";
  return base.slice(0, 120);
}

export function validatePdfMetadata(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): { sanitizedName: string } {
  const { fileName, mimeType, sizeBytes } = params;

  if (!fileName.toLowerCase().endsWith(".pdf")) {
    throw new PdfValidationError(
      "pdf/invalid-extension",
      "Only .pdf files are supported."
    );
  }

  if (mimeType && mimeType !== "application/pdf") {
    throw new PdfValidationError(
      "pdf/invalid-mime",
      "Invalid file type. Please upload a valid PDF document."
    );
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new PdfValidationError("pdf/empty-file", "The selected PDF file is empty.");
  }

  if (sizeBytes > MAX_PDF_SIZE_BYTES) {
    const maxMb = Math.round(MAX_PDF_SIZE_BYTES / (1024 * 1024));
    throw new PdfValidationError(
      "pdf/file-too-large",
      `PDF exceeds the ${maxMb} MB maximum file size limit.`,
      413
    );
  }

  return { sanitizedName: sanitizeDisplayFileName(fileName) };
}

export function assertPdfMagicBytes(buffer: Buffer): void {
  if (buffer.byteLength === 0) {
    throw new PdfValidationError("pdf/empty-file", "The uploaded PDF file is empty.");
  }
  if (buffer.byteLength > MAX_PDF_SIZE_BYTES) {
    const maxMb = Math.round(MAX_PDF_SIZE_BYTES / (1024 * 1024));
    throw new PdfValidationError(
      "pdf/file-too-large",
      `PDF exceeds the ${maxMb} MB maximum file size limit.`,
      413
    );
  }
  const header = buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    throw new PdfValidationError(
      "pdf/invalid-signature",
      "The file does not have a valid PDF signature (%PDF-)."
    );
  }
}
