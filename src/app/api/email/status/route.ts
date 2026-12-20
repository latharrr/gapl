import { NextResponse } from "next/server";
import { emailReady } from "@/lib/resend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ready: await emailReady() });
}
