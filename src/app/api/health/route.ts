import { NextResponse } from "next/server";
import { getFirebaseAdminConfig, isFirebaseClientConfigured } from "@/lib/firebase/config";
import { isGeminiConfigured } from "@/lib/ai/gemini";

export async function GET() {
  const storageProvider = (process.env.STORAGE_PROVIDER ?? "local").trim().toLowerCase();

  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    services: {
      firebaseClient: isFirebaseClientConfigured(),
      firebaseAdmin: getFirebaseAdminConfig() !== null,
      geminiAi: isGeminiConfigured(),
      storageProvider,
      vercelBlobTokenConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
    },
  });
}
