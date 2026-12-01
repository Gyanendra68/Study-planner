import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import type { StudyDocument } from "@/types/study";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        {
          error: {
            code: "db/not-configured",
            message: "Server database access requires Firebase Admin credentials in .env.local.",
          },
        },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? 10);
    const pageLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 25) : 10;
    const cursor = searchParams.get("cursor");

    let query = db
      .collection("documents")
      .where("ownerUid", "==", auth.uid)
      .orderBy("createdAt", "desc")
      .limit(pageLimit + 1);

    if (cursor) {
      query = query.startAfter(cursor);
    }

    const snap = await query.get();
    const docs = snap.docs.map((d) => d.data() as StudyDocument);
    const hasMore = docs.length > pageLimit;
    const items = hasMore ? docs.slice(0, pageLimit) : docs;
    const nextCursor = hasMore ? items[items.length - 1]?.createdAt ?? null : null;

    return NextResponse.json({ documents: items, nextCursor });
  } catch (error) {
    return authErrorResponse(error);
  }
}
