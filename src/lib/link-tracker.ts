import { getAdminDb } from "./firebase-admin";
import { randomBytes } from "node:crypto";
import { SITE_URL } from "./site";

/** Random enough that two links never share an id, and that ids can't be guessed. */
export function newLinkId(): string {
  return randomBytes(8).toString("base64url");
}

export interface TrackableLink {
  id: string;
  campaignId: string;
  emailId: string;
  userId: string;
  name: string;
  targetUrl: string;
  clickCount: number;
  uniqueClicks: number;
  firstClickedAt: string | null;
  lastClickedAt: string | null;
  createdAt: string;
}

export async function createTrackableLink({
  id,
  targetUrl,
  name,
  campaignId = "custom_campaign",
  emailId = "custom_email",
  userId = "anonymous",
}: {
  id?: string;
  targetUrl: string;
  name: string;
  campaignId?: string;
  emailId?: string;
  userId?: string;
}): Promise<string> {
  const db = getAdminDb();
  
  // Use provided ID or generate a compact unique slug
  const shortId = id || newLinkId();
  const docRef = db.collection("trackable_links").doc(shortId);

  const linkDoc: TrackableLink = {
    id: shortId,
    campaignId,
    emailId,
    userId,
    name,
    targetUrl,
    clickCount: 0,
    uniqueClicks: 0,
    firstClickedAt: null,
    lastClickedAt: null,
    createdAt: new Date().toISOString(),
  };
  // create() refuses an id that is taken, so a link can never end up pointing at another link's target.
  await docRef.create(linkDoc);

  // A dedicated links.* domain (routed by src/proxy.ts) when one is configured; otherwise the app's own /api/t route.
  const trackingDomain = process.env.NEXT_PUBLIC_TRACKING_DOMAIN;
  // A tracking domain left pointing at the deploy host sends recipients to the
  // wrong site, so fall back to the app's own /api/t route instead.
  const onDeployHost = trackingDomain ? /(^|\.)vercel\.app(\/|$)/i.test(trackingDomain) : false;
  if (trackingDomain && !onDeployHost) return `https://${trackingDomain}/${shortId}`;
  return `${SITE_URL}/api/t/${shortId}`;
}

export async function getLastTouchAttribution(userId: string) {
  try {
    const db = getAdminDb();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const snap = await db.collection("trackable_links")
      .where("userId", "==", userId)
      .get();

    if (snap.empty) return null;

    const docs = snap.docs.map((d) => d.data());
    const validClicks = docs.filter((d) => d.lastClickedAt && d.lastClickedAt >= thirtyDaysAgo);

    if (validClicks.length === 0) return null;

    // Sort by lastClickedAt descending
    const sorted = validClicks.sort((a, b) => {
      const tA = new Date(a.lastClickedAt!).getTime();
      const tB = new Date(b.lastClickedAt!).getTime();
      return tB - tA;
    });

    const lastClick = sorted[0];
    return {
      campaignId: lastClick.campaignId,
      emailId: lastClick.emailId,
    };
  } catch (err) {
    console.error("Failed to query last touch attribution:", err);
    return null;
  }
}
