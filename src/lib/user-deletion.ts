import { getAdminDb } from "./firebase-admin";

const BATCH_LIMIT = 500;

// Every collection whose documents carry the owner's `userId`.
const USER_COLLECTIONS = [
  "reports",
  "ai_calls",
  "payments",
  "payment_orders",
  "analytics_events",
  "email_messages",
  "email_events",
  "trackable_links",
  "cvs",
];

async function deleteAll(query: FirebaseFirestore.Query): Promise<number> {
  const db = getAdminDb();
  const { docs } = await query.get();
  for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    docs.slice(i, i + BATCH_LIMIT).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  return docs.length;
}

async function deleteUserDocuments(uid: string, collections: string[]): Promise<Record<string, number>> {
  const db = getAdminDb();
  const entries = await Promise.all([
    ...collections.map(async (name) => [name, await deleteAll(db.collection(name).where("userId", "==", uid))] as const),
    (async () => ["roadmaps", await deleteAll(db.collection("users").doc(uid).collection("roadmaps"))] as const)(),
  ]);
  return Object.fromEntries(entries);
}

export async function cascadeDeleteUserData(uid: string) {
  const counts = await deleteUserDocuments(uid, USER_COLLECTIONS);

  // The profile goes last, so a failure above leaves an account that can retry.
  const userRef = getAdminDb().collection("users").doc(uid);
  const exists = (await userRef.get()).exists;
  if (exists) await userRef.delete();
  return { ...counts, users: exists ? 1 : 0 };
}

export async function deleteUserReportsData(uid: string) {
  return deleteUserDocuments(uid, ["reports", "ai_calls"]);
}
