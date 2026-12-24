import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { sendDay7ReminderEmail } from "@/lib/email-service";
import { sendReportReminders } from "@/lib/report-reminders";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await sendReportReminders({
      campaignId: "day_7_reminder",
      ageDays: 7,
      send: (user, report, completedTasks) => sendDay7ReminderEmail(user.uid, user.email, report.id, completedTasks),
    });
    return NextResponse.json({ success: true, ...summary });
  } catch (err: unknown) {
    console.error("Day 7 Reminder Cron failed:", err);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
