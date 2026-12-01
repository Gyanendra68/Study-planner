import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireAuth } from "@/lib/auth/server";
import type { UserProfile } from "@/types/study";

const createProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  preferredLanguage: z.enum(["en", "hi"]).default("en"),
  theme: z.enum(["light", "dark", "system"]).default("system"),
});

const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    preferredLanguage: z.enum(["en", "hi"]).optional(),
    theme: z.enum(["light", "dark", "system"]).optional(),
    onboardingCompleted: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one profile field must be provided.",
  });

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const docRef = db.collection("users").doc(auth.uid);
    const snap = await docRef.get();

    if (!snap.exists) {
      const now = new Date().toISOString();
      const fallbackProfile: UserProfile = {
        uid: auth.uid,
        displayName: auth.token.name ?? auth.email.split("@")[0] ?? "Student",
        email: auth.email,
        emailVerified: auth.emailVerified,
        preferredLanguage: "en",
        theme: "system",
        onboardingCompleted: false,
        createdAt: now,
        updatedAt: now,
      };
      await docRef.set(fallbackProfile);
      return NextResponse.json({ profile: fallbackProfile });
    }

    const data = snap.data() as UserProfile;
    return NextResponse.json({
      profile: {
        ...data,
        emailVerified: auth.emailVerified,
      },
    });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid profile data." } },
        { status: 400 }
      );
    }

    const docRef = db.collection("users").doc(auth.uid);
    const existing = await docRef.get();
    const now = new Date().toISOString();

    if (existing.exists) {
      await docRef.set(
        {
          displayName: parsed.data.displayName,
          preferredLanguage: parsed.data.preferredLanguage,
          theme: parsed.data.theme,
          emailVerified: auth.emailVerified,
          updatedAt: now,
        },
        { merge: true }
      );
      const updated = (await docRef.get()).data() as UserProfile;
      return NextResponse.json({ profile: updated });
    }

    const profile: UserProfile = {
      uid: auth.uid,
      displayName: parsed.data.displayName,
      email: auth.email,
      emailVerified: auth.emailVerified,
      preferredLanguage: parsed.data.preferredLanguage,
      theme: parsed.data.theme,
      onboardingCompleted: false,
      createdAt: now,
      updatedAt: now,
    };

    await docRef.set(profile);
    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { error: { code: "db/not-configured", message: "Firestore Admin is not configured." } },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "validation/invalid-input", message: "Invalid profile update payload." } },
        { status: 400 }
      );
    }

    const docRef = db.collection("users").doc(auth.uid);
    const now = new Date().toISOString();

    await docRef.set(
      {
        ...parsed.data,
        uid: auth.uid,
        email: auth.email,
        emailVerified: auth.emailVerified,
        updatedAt: now,
      },
      { merge: true }
    );

    const updated = (await docRef.get()).data() as UserProfile;
    return NextResponse.json({ profile: updated });
  } catch (error) {
    return authErrorResponse(error);
  }
}
