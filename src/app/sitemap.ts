import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const POSTS = ["why-ats-scores-are-a-myth", "building-project-evidence-that-convinces"];

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/demo", "/pricing", "/about", "/blog", "/privacy", "/terms", "/refund"];
  return [
    ...pages.map((path) => ({
      url: `${SITE_URL}${path}`,
      changeFrequency: (path === "" ? "weekly" : "monthly") as "weekly" | "monthly",
      priority: path === "" ? 1 : path === "/demo" || path === "/pricing" ? 0.8 : 0.5,
    })),
    ...POSTS.map((slug) => ({ url: `${SITE_URL}/blog/${slug}`, changeFrequency: "yearly" as const, priority: 0.4 })),
  ];
}
