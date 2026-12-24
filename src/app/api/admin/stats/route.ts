import { NextRequest, NextResponse } from "next/server";
import { usdToInrRate } from "@/lib/currency";
import { db, collection, getDocs, doc, getDoc, getCountFromServer, query, where } from "@/lib/server-firestore";
import { requireAdmin } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const adminOrError = await requireAdmin(req);
    if (adminOrError instanceof NextResponse) return adminOrError;


    // 1. Server-Side Aggregations (Cheap & Scalable!)
    const [totalUsersCountSnap, totalReportsCountSnap, healthSnap] = await Promise.all([
      getCountFromServer(collection(db, "users")),
      getCountFromServer(collection(db, "reports")),
      getDocs(collection(db, "provider_health")),
    ]);
    const totalUsers = totalUsersCountSnap.data().count;
    const totalReports = totalReportsCountSnap.data().count;

    const providerHealth = healthSnap.docs.map((d) => {
      const data = d.data();
      const requests = Number(data.requests) || 0;
      return { ...data, uptime: requests > 0 ? parseFloat(((Number(data.successes) / requests) * 100).toFixed(1)) : null };
    });

    // Retrieve only recent data (last 30 days) to construct trend lines and perform daily calculations
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    // We construct queries filtering by timestamp
    const usersQuery = query(collection(db, "users"), where("createdAt", ">=", thirtyDaysAgo));
    const reportsQuery = query(collection(db, "reports"), where("createdAt", ">=", thirtyDaysAgo));
    const paymentsQuery = query(collection(db, "payments"), where("createdAt", ">=", thirtyDaysAgo));
    const aiCallsQuery = query(collection(db, "ai_calls"), where("timestamp", ">=", thirtyDaysAgo.toISOString()));
    const eventsQuery = query(collection(db, "analytics_events"), where("timestamp", ">=", thirtyDaysAgo.toISOString()));

    const [usersSnap, reportsSnap, paymentsSnap, aiCallsSnap, eventsSnap] = await Promise.all([
      getDocs(usersQuery),
      getDocs(reportsQuery),
      getDocs(paymentsQuery),
      getDocs(aiCallsQuery),
      getDocs(eventsQuery).catch((): { docs: never[] } => ({ docs: [] })),
    ]);

    const users = usersSnap.docs.map((d) => ({ ...d.data(), uid: d.id }) as FirebaseFirestore.DocumentData);
    const emailByUid = new Map(users.map((u) => [u.uid, u.email]));
    const reports = reportsSnap.docs.map((d) => d.data() ?? {});
    const payments = paymentsSnap.docs.map((d) => d.data() ?? {});
    const aiCalls = aiCallsSnap.docs.map((d) => d.data() ?? {});
    const events = eventsSnap.docs ? eventsSnap.docs.map((d) => d.data() ?? {}) : [];

    // 2. Calculations
    const activeUsers = users.filter((u) => u.suspended !== true).length + (totalUsers - users.length); // approximate active users based on recent delta
    const newUsersToday = users.filter((u) => {
      if (!u.createdAt) return false;
      const created = u.createdAt.toDate ? u.createdAt.toDate() : new Date(u.createdAt);
      return created.toDateString() === new Date().toDateString();
    }).length;

    // Payments calculations
    let totalRevenue = 0;
    let refunds = 0;

    payments.forEach((p) => {
      if (p.status === "captured" || p.status === "refunded") {
        if (p.refunded) {
          refunds += p.amount;
        } else {
          totalRevenue += p.amount;
        }
      }
    });

    // Buyers: accounts that have bought at least one credit pack (or a legacy monthly plan).
    const buyers = users.filter((u) => Number(u.creditsPurchased || 0) > 0 || ["basic", "pro", "premium"].includes(String(u.plan || "").toLowerCase())).length;

    // AI Costs
    let totalAICostToday = 0;

    aiCalls.forEach((call) => {
      const isToday = new Date(call.timestamp).toDateString() === new Date().toDateString();
      if (isToday) {
        totalAICostToday += call.cost || 0;
      }
    });

    // Error calculations
    // Count actual processing errors (crashed/failed reports), NOT recruiter Reject verdicts
    const processingFailures = reports.filter((r) => r.status === "error" || r.status === "failed").length;
    const refundRate = totalRevenue > 0 ? (refunds / (totalRevenue + refunds)) * 100 : 0;
    const conversionRate = users.length > 0 ? (buyers / users.length) * 100 : 0;

    // 3. Build real daily growth charts from the last-30-day query results
    const dailyUsers: Record<string, number> = {};
    const dailyRevenue: Record<string, number> = {};
    const dailyAICost: Record<string, number> = {};

    users.forEach((u) => {
      if (!u.createdAt) return;
      const d = u.createdAt.toDate ? u.createdAt.toDate() : new Date(u.createdAt);
      const key = d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
      dailyUsers[key] = (dailyUsers[key] || 0) + 1;
    });

    payments.forEach((p) => {
      if (!p.createdAt && !p.timestamp) return;
      const raw = p.createdAt || p.timestamp;
      const d = raw?.toDate ? raw.toDate() : new Date(raw);
      const key = d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
      if (p.status === "captured") {
        dailyRevenue[key] = (dailyRevenue[key] || 0) + (p.amount || 0);
      }
    });

    aiCalls.forEach((c) => {
      const d = new Date(c.timestamp);
      const key = d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
      dailyAICost[key] = (dailyAICost[key] || 0) + (c.cost || 0);
    });

    const usersGrowth = Object.entries(dailyUsers).map(([date, count]) => ({ date, users: count }));
    const revenueGrowth = Object.entries(dailyRevenue).map(([date, rev]) => ({ date, revenue: rev }));
    const aiCostTrend = Object.entries(dailyAICost).map(([date, cost]) => ({ date, cost: parseFloat(cost.toFixed(3)) }));

    // Funnel Conversions (real activation events data)
    const landingSessions = new Set(events.filter((e) => e.event === "landing_view").map((e) => e.sessionId || e.userId));
    const signupUsers = new Set(events.filter((e) => e.event === "signup").map((e) => e.userId || e.sessionId));
    const uploadUsers = new Set(events.filter((e) => e.event === "resume_uploaded").map((e) => e.userId || e.sessionId));
    const jdSkippedUsers = new Set(events.filter((e) => e.event === "jd_skipped").map((e) => e.userId || e.sessionId));
    const reportUsers = new Set(events.filter((e) => e.event === "analysis_completed").map((e) => e.userId || e.sessionId));
    const failedUsers = new Set(events.filter((e) => e.event === "analysis_failed").map((e) => e.userId || e.sessionId));
    const paymentUsers = new Set(events.filter((e) => e.event === "payment_success").map((e) => e.userId || e.sessionId));

    // Return users: active on more than 1 distinct calendar day
    const userActivityDays: Record<string, Set<string>> = {};
    events.forEach((e) => {
      const id = e.userId !== "anonymous" ? e.userId : e.sessionId;
      if (!id || id === "unknown") return;
      if (!userActivityDays[id]) userActivityDays[id] = new Set();
      const dateStr = e.timestamp ? new Date(e.timestamp).toDateString() : new Date().toDateString();
      userActivityDays[id].add(dateStr);
    });
    const returnUsers = Object.entries(userActivityDays).filter(([, days]) => days.size >= 2).map(([id]) => id);

    const conversionFunnel = [
      { name: "Landing View", value: landingSessions.size },
      { name: "Sign Up", value: signupUsers.size },
      { name: "Resume Upload", value: uploadUsers.size },
      { name: "JD Skipped", value: jdSkippedUsers.size },
      { name: "Report Created", value: reportUsers.size },
      { name: "Analysis Failed", value: failedUsers.size },
      { name: "Plan Purchased", value: paymentUsers.size },
      { name: "Returning User", value: returnUsers.length },
    ];

    // --- ADVANCED COST ENGINE & PROFITABILITY ---
    // Group costs by Provider, Model, Task, User
    const costByProvider: Record<string, number> = {};
    const costByModel: Record<string, number> = {};
    const costByTask: Record<string, number> = {};
    const costByUser: Record<string, { email: string; cost: number }> = {};

    aiCalls.forEach((call) => {
      const cost = call.cost || 0;
      const prov = call.provider || "Unknown";
      const mdl = call.model || "Unknown";
      const tsk = call.task || "Unknown";
      const uid = call.userId || "anonymous";

      costByProvider[prov] = (costByProvider[prov] || 0) + cost;
      costByModel[mdl] = (costByModel[mdl] || 0) + cost;
      costByTask[tsk] = (costByTask[tsk] || 0) + cost;

      if (!costByUser[uid]) {
        // Look up user email from users list
        costByUser[uid] = { email: emailByUid.get(uid) || uid, cost: 0 };
      }
      costByUser[uid].cost += cost;
    });

    // Format rankings
    const topExpensiveUsers = Object.values(costByUser)
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 10)
      .map(u => ({ email: u.email, cost: parseFloat(u.cost.toFixed(4)) }));

    const topExpensivePrompts = Object.entries(costByTask)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([task, cost]) => ({ task, cost: parseFloat(cost.toFixed(4)) }));

    // Overall AI Cost
    const totalAICost = aiCalls.reduce((acc, c) => acc + (c.cost || 0), 0);

    // Load configurable cost assumptions from Firestore settings (not hardcoded)
    let infrastructureCost = 0;
    let pdfCostPerReport = 0;
    let storageCostPerReport = 0;
    let hostingCostPerReport = 0;
    try {
      const costsRef = doc(db, "settings", "costs");
      const costsSnap = await getDoc(costsRef);
      if (costsSnap.exists()) {
        const costsData = costsSnap.data();
        infrastructureCost = costsData?.infrastructureCost || 0;
        pdfCostPerReport = costsData?.pdfCostPerReport || 0;
        storageCostPerReport = costsData?.storageCostPerReport || 0;
        hostingCostPerReport = costsData?.hostingCostPerReport || 0;
      }
    } catch { /* costs settings doc not found — use zero defaults */ }

    const storageCost = totalReports * storageCostPerReport;
    // Revenue and the configured cost assumptions are INR; AI cost is USD and is converted.
    const fx = usdToInrRate();
    const totalAICostInr = totalAICost * fx;
    const netProfit = totalRevenue - totalAICostInr - storageCost - infrastructureCost;
    const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    const costStats = {
      costByProvider: Object.entries(costByProvider).map(([name, cost]) => ({ name, cost: parseFloat(cost.toFixed(4)) })),
      costByModel: Object.entries(costByModel).map(([name, cost]) => ({ name, cost: parseFloat(cost.toFixed(4)) })),
      costByTask: Object.entries(costByTask).map(([name, cost]) => ({ name, cost: parseFloat(cost.toFixed(4)) })),
      topExpensiveUsers,
      topExpensivePrompts,
      profitability: {
        revenue: totalRevenue,
        aiCost: parseFloat(totalAICost.toFixed(3)),
        aiCostInr: parseFloat(totalAICostInr.toFixed(2)),
        usdToInr: fx,
        storageCost: parseFloat(storageCost.toFixed(2)),
        infrastructureCost,
        profit: parseFloat(netProfit.toFixed(2)),
        margin: parseFloat(netMargin.toFixed(1)),
        unitEconomics: {
          revenuePerReport: parseFloat((totalRevenue / Math.max(1, totalReports)).toFixed(2)),
          aiCostPerReport: parseFloat((totalAICost / Math.max(1, totalReports)).toFixed(3)),
          pdfCostPerReport,
          storageCostPerReport,
          hostingCostPerReport,
          profitPerReport: parseFloat(((totalRevenue / Math.max(1, totalReports)) - (totalAICostInr / Math.max(1, totalReports)) - pdfCostPerReport - storageCostPerReport - hostingCostPerReport).toFixed(2)),
        }
      }
    };

    // Skill gaps aggregated from real reports (last 30 days)
    const skillGapMap: Record<string, number> = {};
    reports.forEach((r) => {
      const careerGaps = r.careerGaps as Array<{ skill: string }> | undefined;
      const gaps: string[] = r.missingSkills || careerGaps?.map((g) => g.skill) || [];
      gaps.forEach((s: string) => {
        skillGapMap[s] = (skillGapMap[s] || 0) + 1;
      });
    });
    const commonSkillGaps = Object.entries(skillGapMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([skill, count]) => ({ skill, count }));

    return NextResponse.json({
      metrics: {
        totalUsers,
        activeUsers,
        newUsersToday,
        totalRevenue,
        revenue30d: totalRevenue,
        reportsCount: reports.length,
        aiCostToday: parseFloat(totalAICostToday.toFixed(4)),
        // profitToday: actual revenue captured today minus AI costs today (not fabricated)
        profitToday: parseFloat((payments.filter((p) => {
          if (p.status !== "captured" || p.refunded) return false;
          const d = p.createdAt?.toDate ? p.createdAt.toDate() : new Date(p.createdAt || 0);
          return d.toDateString() === new Date().toDateString();
        }).reduce((acc: number, p) => acc + (p.amount || 0), 0) - totalAICostToday * usdToInrRate()).toFixed(2)),
        usdToInr: usdToInrRate(),
        conversionRate: parseFloat(conversionRate.toFixed(1)),
        refundRate: parseFloat(refundRate.toFixed(1)),
        processingFailures,
      },
      charts: {
        usersGrowth,
        revenueGrowth,
        aiCostTrend,
        conversionFunnel,
        commonSkillGaps,
      },
      providerHealth,
      costStats,
    });
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
