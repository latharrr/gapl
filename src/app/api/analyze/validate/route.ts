import { NextRequest, NextResponse } from "next/server";
import { clientIp, takeRateLimit } from "@/lib/rate-limit";
import { readResumeFile, validateResumeContent } from "@/lib/resume-parser";

export const runtime = "nodejs";

// Validation runs before sign-in (no AI work), so it is limited per IP instead of per user.
export async function POST(req: NextRequest) {
  try {
    if (!(await takeRateLimit(`validate:${clientIp(req)}`, 20, 10 * 60 * 1000))) {
      return NextResponse.json({ error: "Too many checks. Wait a few minutes and try again." }, { status: 429 });
    }

    const formData = await req.formData();
    const resumeFile = formData.get("resume");
    const resumeText = String(formData.get("resumeText") || "").trim();

    let content = resumeText;
    if (resumeFile instanceof File && resumeFile.size > 0) {
      const file = await readResumeFile(resumeFile);
      if (file.error !== undefined) return NextResponse.json({ error: file.error }, { status: 400 });
      content = file.text;
    }

    const validation = validateResumeContent(content);
    if (!validation.isResume) {
      return NextResponse.json({ error: validation.reason, code: "NOT_A_RESUME" }, { status: 422 });
    }

    // The text is returned so the wizard can keep the resume across the sign-in redirect.
    return NextResponse.json({ success: true, textLength: content.length, resumeText: content });
  } catch (err) {
    console.error("Resume validation error:", err);
    return NextResponse.json({ error: "Failed to validate resume." }, { status: 500 });
  }
}
