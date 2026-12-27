/**
 * The public origin this site is served from.
 *
 * Everything that writes an absolute URL (metadataBase, canonical, og:url, the
 * WebSite JSON-LD, tracked mail links) reads it from here. A stale
 * NEXT_PUBLIC_APP_URL (the old *.vercel.app deploy host) used to win, which put
 * the deploy host in every tracked mail link; only a real custom origin is
 * trusted now.
 */
const CANONICAL_URL = "https://gapl.143.lat";

const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
const isDeployHost = /^https?:\/\/[^/]+\.vercel\.app$/i.test(configured);

export const SITE_URL = configured && !isDeployHost ? configured : CANONICAL_URL;

/** The same origin without the scheme, for places that print the address as text. */
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");
