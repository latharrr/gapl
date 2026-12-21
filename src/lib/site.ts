/**
 * The public origin this site is served from.
 *
 * Set NEXT_PUBLIC_APP_URL in the environment. Everything that writes an absolute
 * URL for crawlers or previews (metadataBase, canonical, og:url, og:image, the
 * WebSite JSON-LD, the address printed in the UI) reads it from here, so the site
 * never points at an old host.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://gapl.143.lat").replace(/\/+$/, "");

/** The same origin without the scheme, for places that print the address as text. */
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");
