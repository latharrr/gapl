import { NextRequest, NextResponse, after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { validateAnalysisPayload } from "@/lib/analysis-validation";
import { releaseAnalysis, reserveAnalysis, UsageLimitError } from "@/lib/analysis-usage";
import { generateAICall } from "@/lib/ai-gateway";
import { getAdminDb, requireUser } from "@/lib/firebase-admin";
import { buildAnalysisPrompt } from "@/lib/prompt";
import { takeRateLimit } from "@/lib/rate-limit";
import { type AnalysisResult } from "@/types/analysis";
import { readResumeFile, validateResumeContent } from "@/lib/resume-parser";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_RESUME_TEXT_LENGTH = 50_000;
const MAX_JD_LENGTH = 10_000;
const ALLOWED_TIERS = new Set(["Mass Recruiter", "Product Startup", "Top Product"]);

export async function POST(req: NextRequest) {
  const userOrError = await requireUser(req);
  if (userOrError instanceof NextResponse) return userOrError;
  const user = userOrError;

  if (!(await takeRateLimit(`analyze:${user.uid}`, 6, 10 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many analysis requests. Please wait a few minutes.", code: "RATE_LIMITED" }, { status: 429 });
  }

  let reserved = false;
  try {
    const formData = await req.formData();
    const resumeFile = formData.get("resume");
    const resumeText = String(formData.get("resumeText") || "").trim();
    const role = String(formData.get("role") || "").trim().slice(0, 80);
    const tier = String(formData.get("tier") || "").trim();
    const jdText = String(formData.get("jdText") || "").trim();

    if (!role || !ALLOWED_TIERS.has(tier)) {
      return NextResponse.json({ error: "Choose a valid role and company tier." }, { status: 400 });
    }
    if (jdText.length > MAX_JD_LENGTH || resumeText.length > MAX_RESUME_TEXT_LENGTH) {
      return NextResponse.json({ error: "The pasted content is too long. Shorten it and try again." }, { status: 400 });
    }

    let content = resumeText;
    if (resumeFile instanceof File && resumeFile.size > 0) {
      const file = await readResumeFile(resumeFile);
      if (file.error !== undefined) return NextResponse.json({ error: file.error }, { status: 400 });
      content = file.text;
    }

    if (content.length > MAX_RESUME_TEXT_LENGTH) {
      return NextResponse.json({ error: "Resume content is too long. Shorten it and try again." }, { status: 400 });
    }
    const validation = validateResumeContent(content);
    if (!validation.isResume) return NextResponse.json({ error: validation.reason, code: "NOT_A_RESUME" }, { status: 422 });

    await reserveAnalysis(user.uid);
    reserved = true;

    const { parsed, traceId } = await generateAICall("ats-evaluation", buildAnalysisPrompt(content, role, tier, jdText || undefined), {
      userId: user.uid,
      validate: validateAnalysisPayload,
    });
    const safePayload = validateAnalysisPayload(parsed);
    const createdAt = new Date().toISOString();
    const reportRef = getAdminDb().collection("reports").doc();
    const result: AnalysisResult = { id: reportRef.id, createdAt, role, companyTier: tier, ...safePayload };

    const { getLastTouchAttribution } = await import("@/lib/link-tracker");
    const attribution = await getLastTouchAttribution(user.uid);

    await reportRef.set({
      ...result,
      userId: user.uid,
      status: "success",
      traceId,
      createdAt: FieldValue.serverTimestamp(),
      createdAtIso: createdAt,
      ...(attribution ? {
        attributedCampaignId: attribution.campaignId,
        attributedEmailId: attribution.emailId,
        attributedAt: createdAt,
      } : {}),
    });

    // Trigger Report Ready Email
    if (user.email) {
      const email = user.email;
      const reportId = reportRef.id;
      const ats = safePayload.atsScore ?? 70;
      const readiness = safePayload.readiness ?? 65;
      after(async () => {
        try {
          const { sendReportReadyEmail } = await import("@/lib/email-service");
          await sendReportReadyEmail(user.uid, email, reportId, ats, readiness);
        } catch (err) {
          console.error("Failed to send Report Ready email:", err);
        }
      });
    }

    return NextResponse.json({ result });
  } catch (error) {
    if (reserved) await releaseAnalysis(user.uid).catch((err) => console.error("CRITICAL: releaseAnalysis failed for", user.uid, err));
    if (error instanceof UsageLimitError) {
      return NextResponse.json({ error: error.message, code: "LIMIT_REACHED" }, { status: 403 });
    }
    console.error("Analysis error:", error);
    return NextResponse.json({ error: "Analysis failed. Please try again.", code: "ANALYSIS_FAILED" }, { status: 500 });
  }
}
