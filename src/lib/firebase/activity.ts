import "server-only";
import { randomUUID } from "node:crypto";
import type { Firestore, Query } from "firebase-admin/firestore";
import type { ActivityEvent } from "@/types/study";

export async function logActivityEvent(params: {
  db: Firestore;
  ownerUid: string;
  eventType: ActivityEvent["eventType"];
  referenceId: string;
  label: string;
  metadata?: Record<string, number>;
}): Promise<void> {
  const eventId = randomUUID();
  const payload = {
    eventId,
    ownerUid: params.ownerUid,
    eventType: params.eventType,
    referenceId: params.referenceId,
    label: params.label.slice(0, 120),
    ...(params.metadata ? { metadata: params.metadata } : {}),
    createdAt: new Date().toISOString(),
  };

  await params.db.collection("activityEvents").doc(eventId).set(payload);
}

export async function batchDeleteByQuery(db: Firestore, query: Query): Promise<number> {
  let deleted = 0;
  while (true) {
    const snapshot = await query.limit(400).get();
    if (snapshot.empty) break;

    const batch = db.batch();
    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += snapshot.size;

    if (snapshot.size < 400) break;
  }
  return deleted;
}
