import { Resend } from "resend";

const apiKey = process.env.RESEND_API_KEY || "re_mock_key";

export const resend = new Resend(apiKey === "re_mock_key" ? "re_dummy" : apiKey);

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  tags?: { name: string; value: string }[];
  /** Files to attach. `content` is base64, which keeps the callers free of Buffers. */
  attachments?: { filename: string; content: string; contentType?: string }[];
}

const isProduction = process.env.NODE_ENV === "production";
const DEFAULT_FROM = "Gapl <hey@gapl.143.lat>";

/** RESEND_FROM_EMAIL may be a bare address (hey@gapl.143.lat); give it the display name either way. */
function fromAddress() {
  const raw = (process.env.RESEND_FROM_EMAIL || DEFAULT_FROM).trim();
  return raw.includes("<") ? raw : `Gapl <${raw}>`;
}

let readyCache: { ready: boolean; at: number } | null = null;

/**
 * Whether email can actually go out: a key is set and the sender's domain is verified in that
 * Resend account. The UI hides "Email me this" until this is true. Cached for 10 minutes.
 */
let sendRejected = false;

export async function emailReady(): Promise<boolean> {
  if (sendRejected) return false;
  if (readyCache && Date.now() - readyCache.at < 10 * 60 * 1000) return readyCache.ready;
  let ready = Boolean(process.env.RESEND_API_KEY) && !fromAddress().includes("@resend.dev");
  if (ready) {
    const domain = fromAddress().match(/@([^>\s]+)/)?.[1]?.toLowerCase();
    const { data, error } = await resend.domains.list().catch((e) => ({ data: null, error: e }));
    // A sending-only key can't list domains; then trust the configuration.
    if (!error && data) {
      ready = data.data.some((d) => d.name.toLowerCase() === domain && (d.status === "verified" || d.status === "partially_verified"));
    }
  }
  readyCache = { ready, at: Date.now() };
  return ready;
}

export async function sendEmail({ to, subject, html, tags, attachments }: SendEmailOptions) {
  if (apiKey === "re_mock_key" || !process.env.RESEND_API_KEY) {
    // Never report a fake success in production: callers would tell users "emailed!" when nothing was sent.
    if (isProduction) {
      console.error(`[EMAIL NOT SENT] RESEND_API_KEY is not set in production. Subject: ${subject}`);
      throw new Error("Email isn't available right now. Please try again later.");
    }
    console.warn(`[MOCK EMAIL SEND]
To: ${Array.isArray(to) ? to.join(", ") : to}
Subject: ${subject}
Html: ${html.substring(0, 300)}...
Tags: ${JSON.stringify(tags || [])}
[Please add a valid RESEND_API_KEY in .env.local to send real emails]`);
    return { success: true, id: `mock-msg-${Math.random().toString(36).substring(2, 11)}`, isMock: true };
  }

  const from = fromAddress();
  if (isProduction && from.includes("@resend.dev")) {
    // Resend's shared test sender only delivers to the Resend account owner.
    console.error("[EMAIL] RESEND_FROM_EMAIL uses resend.dev; verify a sending domain in Resend and set RESEND_FROM_EMAIL.");
  }

  try {
    const response = await resend.emails.send({
      from,
      replyTo: process.env.RESEND_REPLY_TO || "hey@gapl.143.lat",
      to,
      subject,
      html,
      tags,
      ...(attachments && attachments.length
        ? { attachments: attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content, "base64"), contentType: a.contentType })) }
        : {}),
    });

    if (response.error) {
      console.error("Resend API returned an error:", response.error);
      // A sending-only key can't list domains, so a rejected key or unverified sender is only learned here.
      // Sticky until the next deploy (an env change redeploys), so the button doesn't come back every 10 minutes.
      if (response.error.statusCode === 401 || response.error.statusCode === 403) sendRejected = true;
      throw new Error(response.error.message || "Resend API error");
    }

    return { success: true, id: response.data?.id, isMock: false };
  } catch (err) {
    console.error("Failed to send email via Resend:", err);
    throw err;
  }
}
