import { NextRequest, NextResponse, after } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

function parseUserAgent(ua: string) {
  let browser = "Unknown";
  let os = "Unknown";
  let device = "Desktop";

  const uaLower = ua.toLowerCase();

  // Browser check. Edge and Opera also say "chrome", so they go first.
  if (uaLower.includes("edg/") || uaLower.includes("edge")) browser = "Edge";
  else if (uaLower.includes("opera") || uaLower.includes("opr/")) browser = "Opera";
  else if (uaLower.includes("firefox") || uaLower.includes("fxios")) browser = "Firefox";
  else if ((uaLower.includes("chrome") && !uaLower.includes("chromium")) || uaLower.includes("crios")) browser = "Chrome";
  else if (uaLower.includes("safari")) browser = "Safari";

  // OS check. iPhone and iPad say "like Mac OS X", so they go before macOS.
  if (uaLower.includes("windows")) os = "Windows";
  else if (uaLower.includes("iphone") || uaLower.includes("ipad")) {
    os = "iOS";
    device = uaLower.includes("ipad") ? "Tablet" : "Mobile";
  } else if (uaLower.includes("macintosh") || uaLower.includes("mac os")) os = "macOS";
  else if (uaLower.includes("android")) {
    os = "Android";
    device = "Mobile";
  } else if (uaLower.includes("linux")) os = "Linux";

  return { browser, os, device };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id || id.length > 80) {
      return NextResponse.redirect(new URL("/", req.url));
    }

    const db = getAdminDb();
    const docRef = db.collection("trackable_links").doc(id);
    const snap = await docRef.get();

    if (!snap.exists) {
      return NextResponse.redirect(new URL("/", req.url));
    }

    const data = snap.data() ?? {};
    const targetUrl = data.targetUrl || "/";
    const campaignId = data.campaignId || "custom_campaign";
    const emailId = data.emailId || "custom_email";
    const userId = data.userId || "anonymous";

    // 1. Gather Metadata
    const ua = req.headers.get("user-agent") || "";
    const referrer = req.headers.get("referer") || "Direct";
    const country = req.headers.get("x-vercel-ip-country") || "Unknown";
    const { browser, os, device } = parseUserAgent(ua);

    // 2. Cookie Unique Click Detection
    const cookieKey = `gapl_clk_${id}`;
    const hasClickedCookie = req.cookies.has(cookieKey);
    const isUnique = !hasClickedCookie;

    const timestamp = new Date().toISOString();

    // 3. Record the click after the redirect is sent. after() keeps the
    // serverless function alive until these writes settle, so they aren't dropped.
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    const eventType = isUnique ? "email_clicked" : "link_revisited";
    after(async () => {
      const writes: Promise<unknown>[] = [
        docRef.update({
          clickCount: FieldValue.increment(1),
          uniqueClicks: isUnique ? FieldValue.increment(1) : FieldValue.increment(0),
          firstClickedAt: data.firstClickedAt || timestamp,
          lastClickedAt: timestamp,
        }),
        (async () => {
          const eventRef = db.collection("email_events").doc();
          await eventRef.set({
            id: eventRef.id,
            emailId,
            userId,
            type: eventType,
            timestamp,
            metadata: { ip, userAgent: ua, device, browser, os, country, referrer },
          });
        })(),
        db.collection("analytics_events").add({
          event: eventType,
          linkId: id,
          campaignId,
          emailId,
          userId,
          timestamp,
        }),
      ];

      // If linked to an email, update the corresponding message doc
      if (emailId && emailId !== "custom_email" && emailId !== "none") {
        writes.push(
          (async () => {
            const msgRef = db.collection("email_messages").doc(emailId);
            const msgSnap = await msgRef.get();
            if (msgSnap.exists) {
              const message = msgSnap.data() ?? {};
              // A click never hides that the message bounced, failed or was reported as spam.
              const terminal = ["bounced", "complained", "failed", "unsubscribed"].includes(message.status);
              await msgRef.update({
                ...(terminal ? {} : { status: "clicked" }),
                clickedAt: message.clickedAt || timestamp,
                firstVisitAt: message.firstVisitAt || timestamp,
              });
            }
          })()
        );
      }

      const results = await Promise.allSettled(writes);
      results.forEach((r) => {
        if (r.status === "rejected") console.error("Click tracking write failed:", r.reason);
      });
    });

    // 4. Set Cookie and Redirect
    const absoluteTargetUrl = targetUrl.startsWith("http")
      ? targetUrl
      : `${SITE_URL}${targetUrl.startsWith("/") ? "" : "/"}${targetUrl}`;

    const redirectResponse = NextResponse.redirect(new URL(absoluteTargetUrl));
    if (isUnique) {
      redirectResponse.cookies.set(cookieKey, "1", {
        maxAge: 60 * 60 * 24 * 365, // 1 year
        path: "/",
        httpOnly: true,
        sameSite: "lax",
      });
    }

    return redirectResponse;
  } catch (err) {
    console.error("Link redirect failed:", err);
    return NextResponse.redirect(new URL(SITE_URL));
  }
}
