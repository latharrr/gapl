import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Signed-in, per-user and internal areas stay out of search results.
      disallow: ["/admin", "/dashboard", "/report/", "/api/", "/auth/", "/analyze", "/tailor", "/cv-builder"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
