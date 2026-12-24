import { getAdminDb } from "./firebase-admin";

const DAY = 24 * 60 * 60 * 1000;
// Cron runs drift, so each window reaches half a day further back than one run needs.
// The sent-already check keeps the overlap from mailing anyone twice.
const OVERLAP = DAY / 2;

export interface ReminderReport {
  id: string;
  careerGaps?: { skill?: string; recommendedProject?: string }[];
}

interface ReminderOptions {
  campaignId: string;
  /** How old a report must be, in days, for its owner to get this reminder. */
  ageDays: number;
  /** Return false to skip this user (for example, because there is nothing to remind them of). */
  send: (user: { uid: string; email: string }, report: ReminderReport, completedTasks: number) => Promise<unknown | false>;
}

/** Emails the owner of every report that reached `ageDays` since the last run, once per user per campaign. */
export async function sendReportReminders({ campaignId, ageDays, send }: ReminderOptions) {
  const db = getAdminDb();
  const newest = new Date(Date.now() - ageDays * DAY);
  const oldest = new Date(newest.getTime() - DAY - OVERLAP);
  const reports = await db
    .collection("reports")
    .where("createdAt", ">=", oldest)
    .where("createdAt", "<=", newest)
    .orderBy("createdAt", "desc")
    .get();

  const handled = new Set<string>();
  let sent = 0;
  let failed = 0;

  for (const snapshot of reports.docs) {
    const report = { ...snapshot.data(), id: snapshot.id } as ReminderReport & { userId?: string };
    const uid = report.userId;
    if (!uid || handled.has(uid)) continue;
    handled.add(uid);

    // One bad address or failed send must not stop the rest of the run.
    try {
      const userRef = db.collection("users").doc(uid);
      const [user, previous, roadmap] = await Promise.all([
        userRef.get(),
        db.collection("email_messages").where("userId", "==", uid).where("campaignId", "==", campaignId).limit(1).get(),
        userRef.collection("roadmaps").doc(report.id).get(),
      ]);
      const email = user.data()?.email;
      if (!email || user.data()?.suspended === true || !previous.empty) continue;

      const completed = roadmap.data()?.completedTasks;
      const result = await send({ uid, email }, report, Array.isArray(completed) ? completed.length : 0);
      if (result !== false) sent += 1;
    } catch (err) {
      failed += 1;
      console.error(`Reminder ${campaignId} failed for ${uid}:`, err);
    }
  }

  return { processed: reports.size, sent, failed };
}
