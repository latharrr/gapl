import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Short links: links.gapl.in/abc123 is served by /api/t/abc123. */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  if (url.pathname.startsWith("/api/t/")) return NextResponse.next();
  url.pathname = `/api/t${url.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Only the links.* host reaches the proxy, so the app itself never pays for it.
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      has: [{ type: "header", key: "host", value: "links\\..*" }],
    },
  ],
};
