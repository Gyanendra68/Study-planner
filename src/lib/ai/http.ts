import { NextResponse } from "next/server";
import { AiServiceError } from "./gemini";
import { AuthError, authErrorResponse } from "@/lib/auth/server";

export function safeLogAiEvent(params: {
  requestId: string;
  route: string;
  status: number;
  category: string;
}): void {
  // Never log secrets, raw prompts, or document text
  console.info(
    JSON.stringify({
      requestId: params.requestId,
      route: params.route,
      status: params.status,
      category: params.category,
    })
  );
}

export function aiRouteErrorResponse(
  requestId: string,
  route: string,
  error: unknown
): NextResponse {
  if (error instanceof AiServiceError) {
    safeLogAiEvent({ requestId, route, status: error.status, category: error.code });
    return NextResponse.json(
      { error: { code: error.code, message: error.message }, requestId },
      { status: error.status }
    );
  }
  if (error instanceof AuthError) {
    safeLogAiEvent({ requestId, route, status: error.status, category: error.code });
    return authErrorResponse(error);
  }
  safeLogAiEvent({ requestId, route, status: 500, category: "internal/error" });
  return NextResponse.json(
    { error: { code: "internal/error", message: "Unexpected error." }, requestId },
    { status: 500 }
  );
}
