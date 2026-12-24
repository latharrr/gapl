/** Rolling limit on the "email me this" buttons: a few sends, then a wait. Counters live on the user document. */
export const EMAIL_WINDOW_MS = 8 * 60 * 60 * 1000;
export const EMAIL_WINDOW_MAX = 3;

export type EmailWindowKind = "cv" | "summary";

export interface EmailWindow {
  sent: number;
  /** Null when no window is open; the next send opens one. */
  resetAt: Date | null;
  blocked: boolean;
}

export function readEmailWindow(user: Record<string, unknown>, kind: EmailWindowKind, now = Date.now()): EmailWindow {
  const start = Number(user[`${kind}EmailWindowStart`]) || 0;
  const active = now - start < EMAIL_WINDOW_MS;
  const sent = active ? Number(user[`${kind}EmailWindowCount`]) || 0 : 0;
  return { sent, resetAt: active ? new Date(start + EMAIL_WINDOW_MS) : null, blocked: sent >= EMAIL_WINDOW_MAX };
}

/** The user fields to store after a successful send. */
export function nextEmailWindow(window: EmailWindow, kind: EmailWindowKind, now = Date.now()) {
  return {
    [`${kind}EmailWindowCount`]: window.sent + 1,
    ...(window.resetAt ? {} : { [`${kind}EmailWindowStart`]: now }),
  };
}

/** Servers run in UTC; the audience is in India. */
export function formatResetTime(date: Date): string {
  return `${date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST`;
}
