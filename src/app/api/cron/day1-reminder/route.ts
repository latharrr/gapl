import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { sendDay1ReminderEmail } from "@/lib/email-service";
import { sendReportReminders } from "@/lib/report-reminders";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await sendReportReminders({
      campaignId: "day_1_reminder",
      ageDays: 1,
      send: async (user, report, completedTasks) => {
        const gap = report.careerGaps?.[0];
        // Only people who haven't started, and only with the gap their own report named.
        if (completedTasks > 0 || !gap?.skill || !gap.recommendedProject) return false;
        return sendDay1ReminderEmail(user.uid, user.email, report.id, gap.skill, gap.recommendedProject);
      },
    });
    return NextResponse.json({ success: true, ...summary });
  } catch (err: unknown) {
    console.error("Day 1 Reminder Cron failed:", err);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
