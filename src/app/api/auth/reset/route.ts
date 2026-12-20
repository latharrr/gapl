import { NextRequest, NextResponse } from "next/server";
import { generatePasswordResetLink } from "@/lib/firebase-admin";
import { emailButton, emailLayout, escapeHtml } from "@/lib/email-layout";
import { takeRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/resend";

export const runtime = "nodejs";

const SENT = { ok: true };

// Sends the reset link through Resend: Firebase's own mailer (noreply@<project>.firebaseapp.com) lands in spam or never arrives.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (
    !(await takeRateLimit(`reset-ip:${ip}`, 10, 60 * 60 * 1000)) ||
    !(await takeRateLimit(`reset-email:${email}`, 3, 60 * 60 * 1000))
  ) {
    return NextResponse.json({ error: "Too many reset requests. Please wait and try again." }, { status: 429 });
  }

  let link: string;
  try {
    link = await generatePasswordResetLink(email);
  } catch (error) {
    // Same answer whether or not an account exists, so this can't be used to probe for users.
    if ((error as { code?: string })?.code === "auth/user-not-found") return NextResponse.json(SENT);
    console.error("Password reset link failed:", error);
    return NextResponse.json({ error: "Couldn't send the reset email. Please try again.", fallback: true }, { status: 503 });
  }

  try {
    await sendEmail({
      to: email,
      subject: "Reset your Gapl password",
      html: emailLayout(
        `<p style="margin:0 0 14px 0;">Someone asked to reset the password for ${escapeHtml(email)} on Gapl. If that was you, choose a new one here:</p>` +
          `<p style="margin:0 0 18px 0;">${emailButton(link, "Choose a new password")}</p>` +
          `<p style="margin:0;font-size:13px;">The link works once and expires in an hour. If you didn't ask for this, ignore this email; your password stays the same.</p>`,
        { preheader: "Your password reset link for Gapl." }
      ),
      tags: [{ name: "category", value: "password_reset" }],
    });
  } catch {
    // Resend isn't configured yet: the client falls back to Firebase's own reset mail.
    return NextResponse.json({ error: "Couldn't send the reset email.", fallback: true }, { status: 503 });
  }
  return NextResponse.json(SENT);
}
