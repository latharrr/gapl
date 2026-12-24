import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireUser } from "@/lib/firebase-admin";
import { sendEmail } from "@/lib/resend";
import { EMAIL_WINDOW_MAX, formatResetTime, nextEmailWindow, readEmailWindow } from "@/lib/email-window";
import { emailLayout, emailButton, escapeHtml, EMAIL } from "@/lib/email-layout";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

interface ReportCareerGap {
  skill?: string;
  priority?: string;
  gapName?: string;
  recommendedProject?: string;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userOrError = await requireUser(req);
    if (userOrError instanceof NextResponse) return userOrError;
    const user = userOrError;

    const { id } = await params;
    if (!id || id.length > 160) {
      return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
    }

    // The signed-in user's document was loaded by requireUser, counters included.
    const sendWindow = readEmailWindow(user, "summary");
    if (sendWindow.blocked && sendWindow.resetAt) {
      return NextResponse.json(
        {
          error: `You've sent this report summary ${EMAIL_WINDOW_MAX} times. Try again after ${formatResetTime(sendWindow.resetAt)}.`,
          remaining: 0,
          resetAt: sendWindow.resetAt.toISOString(),
        },
        { status: 429 }
      );
    }

    const db = getAdminDb();
    const snapshot = await db.collection("reports").doc(id).get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    const report = snapshot.data() ?? {};
    if (report.userId !== user.uid) {
      return NextResponse.json({ error: "Access denied." }, { status: 403 });
    }

    const careerGaps = report.careerGaps || [];

    const verdict: string = report.recruiterVerdict?.verdict ?? "";
    const verdictColor = verdict === "Shortlist" ? EMAIL.success : verdict === "Maybe" ? "#94600a" : EMAIL.danger;
    const gapRows = careerGaps
      .map(
        (gap: ReportCareerGap, i: number) => `
        <tr style="${i % 2 ? "background-color:${EMAIL.band};" : ""}">
          <td style="padding:10px 12px;font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;white-space:nowrap;color:${gap.priority === "Critical" ? EMAIL.danger : EMAIL.muted};">${escapeHtml(gap.priority ?? "")}</td>
          <td style="padding:10px 12px;font-weight:700;">${escapeHtml(gap.skill ?? gap.gapName ?? "Skill gap")}</td>
          <td style="padding:10px 12px;color:${EMAIL.fix};font-weight:600;">${escapeHtml(gap.recommendedProject ?? "See your roadmap")}</td>
        </tr>`
      )
      .join("");

    const bodyHtml = emailLayout(
      `<h1 style="margin:0 0 10px 0;font-size:26px;line-height:1.15;font-weight:800;letter-spacing:-0.025em;">Your report summary</h1>
       <p style="margin:0 0 14px 0;">${escapeHtml(report.role)} · ${escapeHtml(report.companyTier)}</p>
       <p style="margin:0 0 18px 0;"><span style="display:inline-block;border:2px solid ${verdictColor};color:${verdictColor};border-radius:4px;padding:3px 10px;font-size:14px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;">${escapeHtml(verdict || "Pending")}</span></p>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px 0;border:1px solid ${EMAIL.rule};border-radius:8px;background-color:#ffffff;"><tr>
         <td style="padding:14px 16px;border-right:1px solid ${EMAIL.rule};"><p style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${EMAIL.muted};">ATS</p><span style="font-size:28px;font-weight:700;letter-spacing:-0.02em;">${escapeHtml(report.atsScore)}</span></td>
         <td style="padding:14px 16px;"><p style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${EMAIL.muted};">Readiness</p><span style="font-size:28px;font-weight:700;letter-spacing:-0.02em;">${escapeHtml(report.readiness)}</span></td>
       </tr></table>
       ${report.recruiterVerdict?.reason ? `<p style="margin:0 0 18px 0;"><strong>Why:</strong> ${escapeHtml(report.recruiterVerdict.reason)}</p>` : ""}
       ${gapRows ? `<p style="margin:0 0 6px 0;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${EMAIL.muted};">Gaps and what to build</p>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${EMAIL.rule};border-radius:8px;background-color:#ffffff;font-size:13px;text-align:left;">${gapRows}</table>` : ""}
       <div style="margin:28px 0 0 0;">${emailButton(`${SITE_URL}/report/${encodeURIComponent(id)}`, "Open my full report")}</div>`,
      { preheader: `${verdict || "Report"} · Readiness ${report.readiness}` }
    );

    await sendEmail({
      to: user.email,
      subject: `Gapl Report Summary: ${report.role}`,
      html: bodyHtml,
    });

    await db.collection("users").doc(user.uid).set(nextEmailWindow(sendWindow, "summary"), { merge: true });

    const sent = sendWindow.sent + 1;
    return NextResponse.json({ success: true, remaining: EMAIL_WINDOW_MAX - sent, total: EMAIL_WINDOW_MAX, sent });
  } catch (err: unknown) {
    console.error("Failed to email report:", err);
    return NextResponse.json({ error: "Failed to send email." }, { status: 500 });
  }
}
