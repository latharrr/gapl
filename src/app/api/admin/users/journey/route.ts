import { NextRequest, NextResponse } from "next/server";
import { db, collection, getDocs, doc, getDoc, query, where } from "@/lib/server-firestore";
import { requireAdmin } from "@/lib/firebase-admin";
import { creditBalance } from "@/lib/plans";
import { serializeTimestamps, toIso } from "@/lib/timestamps";

export const runtime = "nodejs";

interface TimelineEntry {
  id: string;
  type: "audit" | "report" | "ai_call" | "payment" | "system";
  timestamp: string;
  title: string;
  description: string;
  meta: string;
}

export async function GET(req: NextRequest) {
  try {
    // SECURITY: Verify Firebase ID token and admin role via Admin SDK
    const adminOrError = await requireAdmin(req);
    if (adminOrError instanceof NextResponse) return adminOrError;

    const { searchParams } = new URL(req.url);
    const targetUid = searchParams.get("userId");
    if (!targetUid) {
      return NextResponse.json({ error: "Missing userId parameter." }, { status: 400 });
    }

    // 1. Fetch user doc
    const userRef = doc(db, "users", targetUid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    const userData = userSnap.data();

    const timeline: TimelineEntry[] = [];

    // 2. Fetch User registrations / audits
    const auditRef = collection(db, "audit_logs");
    const reportsRef = collection(db, "reports");
    const aiRef = collection(db, "ai_calls");
    const paymentsRef = collection(db, "payments");
    const [auditSnap, reportsSnap, aiSnap, paymentsSnap] = await Promise.all([
      getDocs(query(auditRef, where("targetUserId", "==", targetUid))),
      getDocs(query(reportsRef, where("userId", "==", targetUid))),
      getDocs(query(aiRef, where("userId", "==", targetUid))),
      getDocs(query(paymentsRef, where("userId", "==", targetUid))),
    ]);
    auditSnap.docs.forEach((d) => {
      const data = d.data();
      timeline.push({
        id: d.id,
        type: "audit",
        timestamp: data.timestamp,
        title: data.action,
        description: data.details,
        meta: `Admin: ${data.adminEmail}`,
      });
    });

    // 3. Fetch Reports
    reportsSnap.docs.forEach((d) => {
      const data = d.data();
      timeline.push({
        id: d.id,
        type: "report",
        timestamp: toIso(data.createdAt) ?? "",
        title: "Report Generated",
        description: `ATS score optimized for '${data.role}' role. (Verdict: ${data.recruiterVerdict?.verdict || "Maybe"})`,
        meta: `Report ID: ${d.id}`,
      });
    });

    // 4. Fetch AI Calls
    aiSnap.docs.forEach((d) => {
      const data = d.data();
      timeline.push({
        id: d.id,
        type: "ai_call",
        timestamp: data.timestamp,
        title: "AI Invocation",
        description: `Executed '${data.task}' via ${data.provider} (${data.model})`,
        meta: `Latency: ${data.latency}ms · Cost: $${data.cost || 0}`,
      });
    });

    // 5. Fetch Payments
    paymentsSnap.docs.forEach((d) => {
      const data = d.data();
      timeline.push({
        id: d.id,
        type: "payment",
        timestamp: toIso(data.createdAt) ?? data.timestamp ?? "",
        title: `Payment ${String(data.status || "unknown").toUpperCase()}`,
        description: data.pack
          ? `Pack: ${data.pack} · ${data.credits} credits · ₹${data.amount}`
          : `Plan: ${String(data.plan || "unknown").toUpperCase()} · ₹${data.amount}`,
        meta: `Order: ${data.orderId}`,
      });
    });

    // Add baseline account creation timeline
    if (userData.createdAt) {
      timeline.push({
        id: "creation",
        type: "system",
        timestamp: toIso(userData.createdAt) ?? "",
        title: "Account Created",
        description: `Registered email profile on Gapl platform.`,
        meta: `Credits: ${creditBalance(userData)}`,
      });
    }

    // Sort chronologically (oldest to newest for user journey flow)
    const sortedTimeline = timeline.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    return NextResponse.json({
      user: serializeTimestamps({ uid: targetUid, ...userData }),
      timeline: sortedTimeline,
    });
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
