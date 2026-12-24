import { NextRequest, NextResponse } from "next/server";
import { generateAICall } from "@/lib/ai-gateway";
import { releaseAnalysis, reserveAnalysis, UsageLimitError } from "@/lib/analysis-usage";
import { validateCvResult } from "@/lib/cv-validation";
import { requireUser } from "@/lib/firebase-admin";
import { takeRateLimit } from "@/lib/rate-limit";
import { readResumeFile } from "@/lib/resume-parser";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_RESUME_CHARS = 12_000;
const MAX_JD_CHARS = 6_000;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max) + "\n[truncated]";
}

function buildCVPrompt(
  resumeText: string,
  role: string,
  seniority: string,
  companyType: string,
  companyName: string,
  jdText?: string
): string {
  const resume = truncate(resumeText.trim(), MAX_RESUME_CHARS);
  const jd = jdText ? truncate(jdText.trim(), MAX_JD_CHARS) : null;

  return `You are an evidence-focused resume editor. Improve ATS fit for a ${seniority} ${role} role${companyName ? ` at ${companyName}` : ""} without inventing facts.

${jd ? `Job Description:\n${jd}\n` : ""}
Original Resume:
${resume}

ATS FIT RULES (strictly follow all):
1. Use relevant keywords from the job description and role when the candidate's evidence supports them
2. Every bullet MUST start with a strong past-tense action verb (Led, Built, Engineered, Reduced, Improved, Designed, Deployed, Increased, Automated, Optimised)
3. Use quantified metrics only when they exist in the original resume. Never invent or infer metrics.
4. Skills section MUST contain all major technical keywords for a ${seniority} ${role} in ${companyType} companies
5. Objective must mention the exact role title and company type
6. Education section must list relevant coursework matching the role
7. Never fabricate experience, companies, or degrees — only enhance what exists
8. Remove anything that dilutes keyword density (generic filler phrases, weak verbs)
9. Keep section headings standard: OBJECTIVE, EDUCATION, SKILLS, EXPERIENCE, PROJECTS — ATS recognises these

Return ONLY valid JSON:

{
  "name": <string>,
  "phone": <string>,
  "location": <string>,
  "email": <string>,
  "linkedin": <string or "">,
  "github": <string or "">,
  "objective": <1-2 sentences, mention exact role title and ${companyType} company type>,
  "education": [
    {
      "degree": <string>,
      "institution": <string>,
      "year": <string>,
      "coursework": <comma-separated relevant courses for the role>
    }
  ],
  "skills": [
    { "category": <string>, "items": <comma-separated, dense with ATS keywords> }
  ],
  "experience": [
    {
      "role": <string>,
      "company": <string>,
      "location": <string>,
      "duration": <string>,
      "bullets": [<start with action verb + quantified metric>, ...]
    }
  ],
  "projects": [
    {
      "name": <string>,
      "description": <tech stack + quantified impact, mention relevant technologies for ${role}>
    }
  ],
  "activities": [<string>],
  "atsScore": <honest estimated ATS fit score 0-100>,
  "originalAtsScore": <estimated original ATS score>,
  "keywordsInjected": [<all keywords you added, max 15>],
  "bulletsImproved": <count of bullets you rewrote>,
  "topWin": <single most impactful change made>
}

Valid JSON only — no trailing commas, no markdown.`;
}

export async function POST(req: NextRequest) {
  const userOrError = await requireUser(req);
  if (userOrError instanceof NextResponse) return userOrError;
  const user = userOrError;

  if (!(await takeRateLimit(`cv-builder:${user.uid}`, 6, 10 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many CV builder requests. Please wait a few minutes." }, { status: 429 });
  }

  let reserved = false;
  try {
    let resumeText = "";
    let role = "";
    let seniority = "";
    let companyType = "";
    let companyName = "";
    let jdText = "";

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      // ── File upload path ──────────────────────────────────────────────────
      const form = await req.formData();
      role        = String(form.get("role") || "");
      seniority   = String(form.get("seniority") || "");
      companyType = String(form.get("companyType") || "");
      companyName = String(form.get("companyName") || "");
      jdText      = String(form.get("jdText") || "");

      const upload = form.get("resumeFile");
      if (!(upload instanceof File)) {
        return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
      }
      const file = await readResumeFile(upload);
      if (file.error !== undefined) return NextResponse.json({ error: file.error }, { status: 400 });
      resumeText = file.text;
    } else {
      // ── JSON / paste path ─────────────────────────────────────────────────
      const body = await req.json();
      resumeText  = body.resumeText  || "";
      role        = body.role        || "";
      seniority   = body.seniority   || "";
      companyType = body.companyType || "";
      companyName = body.companyName || "";
      jdText      = body.jdText      || "";
      if ([resumeText, role, seniority, companyType, companyName, jdText].some((v) => typeof v !== "string")) {
        return NextResponse.json({ error: "All fields must be text." }, { status: 400 });
      }
    }

    if (!role || !seniority || !companyType) {
      return NextResponse.json(
        { error: "role, seniority and companyType are required." },
        { status: 400 }
      );
    }

    if (!resumeText || resumeText.trim().length < 80) {
      return NextResponse.json(
        { error: "Resume content is too short. Please upload a valid resume." },
        { status: 400 }
      );
    }
    if (resumeText.length > 50000 || jdText.length > 10000 || role.length > 80 || seniority.length > 40 || companyType.length > 80 || companyName.length > 120) {
      return NextResponse.json({ error: "One or more fields are too long." }, { status: 400 });
    }

    const prompt = buildCVPrompt(resumeText, role, seniority, companyType, companyName, jdText);

    try {
      await reserveAnalysis(user.uid, "build another CV");
      reserved = true;
      const { parsed } = await generateAICall("resume-optimization", prompt, {
        userId: user.uid,
        validate: validateCvResult,
      });

      return NextResponse.json({ result: validateCvResult(parsed) });
    } catch (err: unknown) {
      if (reserved) await releaseAnalysis(user.uid).catch((error) => console.error("CRITICAL: releaseAnalysis failed for", user.uid, error));
      if (err instanceof UsageLimitError) {
        return NextResponse.json({ error: err.message, code: "LIMIT_REACHED" }, { status: 403 });
      }
      console.error("CV generation failed:", err);
      return NextResponse.json(
        { error: "CV generation failed. Please try again." },
        { status: 500 }
      );
    }
  } catch (err: unknown) {
    const error = err as { message?: string };
    console.error("CV Builder error:", error);
    return NextResponse.json(
      { error: "CV generation failed. Please try again." },
      { status: 500 }
    );
  }
}
