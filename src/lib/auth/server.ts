import { NextResponse } from "next/server";
import type { DecodedIdToken } from "firebase-admin/auth";
import { getAdminAuth } from "@/lib/firebase/admin";

export interface AuthenticatedContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  token: DecodedIdToken;
}

export class AuthError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function requireAuth(request: Request): Promise<AuthenticatedContext> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    throw new AuthError(
      503,
      "auth/not-configured",
      "Firebase Admin SDK is not configured on the server yet."
    );
  }

  const token = extractBearerToken(request);
  if (!token) {
    throw new AuthError(401, "auth/missing-token", "Authentication required.");
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    return {
      uid: decoded.uid,
      email: decoded.email ?? "",
      emailVerified: Boolean(decoded.email_verified),
      token: decoded,
    };
  } catch {
    throw new AuthError(401, "auth/invalid-token", "Invalid or expired authentication token.");
  }
}

export function assertOwnership(ownerUid: string, currentUid: string): void {
  if (!ownerUid || ownerUid !== currentUid) {
    throw new AuthError(403, "auth/forbidden", "You do not have permission to access this resource.");
  }
}

export function authErrorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status }
    );
  }
  return NextResponse.json(
    { error: { code: "internal/error", message: "An unexpected server error occurred." } },
    { status: 500 }
  );
}
