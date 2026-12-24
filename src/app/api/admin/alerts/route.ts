import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireAdmin } from "@/lib/firebase-admin";
import { computeAlerts } from "@/lib/alerts-calculator";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const adminOrError = await requireAdmin(req);
    if (adminOrError instanceof NextResponse) return adminOrError;

    const db = getAdminDb();
    const count = async (name: string) => (await db.collection(name).count().get()).data().count;
    const [alerts, totalSent, reportsCount, paymentsCount] = await Promise.all([
      computeAlerts(db),
      count("email_messages"),
      count("reports"),
      count("payments"),
    ]);

    return NextResponse.json({
      alerts,
      timestamp: new Date().toISOString(),
      counts: {
        totalSent,
        reportsCount,
        paymentsCount,
      },
    });
  } catch (err: unknown) {
    console.error("Failed to fetch alerts:", err);
    const message = err instanceof Error ? err.message : undefined;
    return NextResponse.json({ error: message || "Failed to load alerts." }, { status: 500 });
  }
}
