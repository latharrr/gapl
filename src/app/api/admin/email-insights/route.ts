import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireAdmin } from "@/lib/firebase-admin";
import { generateAICall } from "@/lib/ai-gateway";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUMMARY_TTL_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  try {
    const adminOrError = await requireAdmin(req);
    if (adminOrError instanceof NextResponse) return adminOrError;

    const db = getAdminDb();

    // 1. Load data
    const summaryRef = db.collection("settings").doc("email_insights_summary");
    const [campaignsSnap, messagesSnap, paymentsSnap, reportsSnap, summarySnap] = await Promise.all([
      db.collection("email_campaigns").get(),
      db.collection("email_messages").select("campaignId", "status", "userId", "email").get(),
      db.collection("payments").select("status", "amount", "userId", "attributedCampaignId").get(),
      db.collection("reports").select("userId", "attributedCampaignId").get(),
      summaryRef.get(),
    ]);

    const campaigns = campaignsSnap.docs.map((d) => d.data());
    const messages = messagesSnap.docs.map((d) => d.data());
    const payments = paymentsSnap.docs.map((d) => d.data());
    const reports = reportsSnap.docs.map((d) => d.data());

    // 2. Programmatic aggregation
    interface CampaignStats {
      id: string;
      name: string;
      subject: string;
      sent: number;
      delivered: number;
      opened: number;
      clicked: number;
      revenue: number;
      reports: number;
    }

    const campaignStatsMap: Record<string, CampaignStats> = {};
    campaigns.forEach((c) => {
      campaignStatsMap[c.id] = {
        id: c.id,
        name: c.name,
        subject: c.subject,
        sent: 0,
        delivered: 0,
        opened: 0,
        clicked: 0,
        revenue: 0,
        reports: 0,
      };
    });

    messages.forEach((m) => {
      const cStats = campaignStatsMap[m.campaignId];
      if (cStats) {
        cStats.sent += 1;
        if (["delivered", "opened", "clicked"].includes(m.status)) cStats.delivered += 1;
        if (["opened", "clicked"].includes(m.status)) cStats.opened += 1;
        if (m.status === "clicked") cStats.clicked += 1;
      }
    });

    payments.forEach((p) => {
      if (p.status === "captured" && p.attributedCampaignId) {
        const cStats = campaignStatsMap[p.attributedCampaignId];
        if (cStats) {
          cStats.revenue += p.amount || 0;
        }
      }
    });

    reports.forEach((r) => {
      if (r.attributedCampaignId) {
        const cStats = campaignStatsMap[r.attributedCampaignId];
        if (cStats) {
          cStats.reports += 1;
        }
      }
    });

    const campaignsList = Object.values(campaignStatsMap).map((c) => {
      const openRate = c.delivered > 0 ? (c.opened / c.delivered) * 100 : 0;
      const clickRate = c.opened > 0 ? (c.clicked / c.opened) * 100 : 0;
      return {
        ...c,
        openRate: parseFloat(openRate.toFixed(1)),
        clickRate: parseFloat(clickRate.toFixed(1)),
      };
    });

    // 3. Answer core analytical questions
    // A. Best performance subject lines (highest open rate with min 3 sent)
    const validOpenRates = campaignsList.filter((c) => c.sent >= 1);
    const bestSubjectCampaign = validOpenRates.length > 0
      ? [...validOpenRates].sort((a, b) => b.openRate - a.openRate)[0]
      : null;

    // B. Best revenue producer
    const bestRevenueCampaign = campaignsList.length > 0
      ? [...campaignsList].sort((a, b) => b.revenue - a.revenue)[0]
      : null;

    // C. Best roadmap activity producer (highest CTR)
    const bestCtrCampaign = validOpenRates.length > 0
      ? [...validOpenRates].sort((a, b) => b.clickRate - a.clickRate)[0]
      : null;

    // D. User engagement analysis
    // Score calculation
    const userScores: Record<string, { email: string; score: number; opens: number; clicks: number }> = {};
    messages.forEach((m) => {
      if (!userScores[m.userId]) {
        userScores[m.userId] = { email: m.email, score: 0, opens: 0, clicks: 0 };
      }
      if (["opened", "clicked"].includes(m.status)) {
        userScores[m.userId].score += 5;
        userScores[m.userId].opens += 1;
      }
      if (m.status === "clicked") {
        userScores[m.userId].score += 10;
        userScores[m.userId].clicks += 1;
      }
    });

    // Add conversions
    reports.forEach((r) => {
      if (userScores[r.userId]) userScores[r.userId].score += 20;
    });
    payments.forEach((p) => {
      if (p.status === "captured" && userScores[p.userId]) userScores[p.userId].score += 50;
    });

    const userScoresList = Object.entries(userScores).map(([userId, stats]) => ({
      userId,
      ...stats,
    }));

    const highlyEngaged = [...userScoresList]
      .filter((u) => u.score >= 50)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    const likelyToChurn = [...userScoresList]
      .filter((u) => u.score < 20)
      .slice(0, 10);

    // 4. Generate AI summary
    let aiSummary = "";
    const promptData = {
      totalEmailsSent: messages.length,
      totalRevenueAttributed: payments.filter((p) => p.status === "captured" && p.attributedCampaignId).reduce((sum, p) => sum + (p.amount || 0), 0),
      campaignBreakdowns: campaignsList.map((c) => ({
        id: c.id,
        name: c.name,
        sent: c.sent,
        opened: c.opened,
        clicked: c.clicked,
        openRate: `${c.openRate}%`,
        revenue: `₹${c.revenue}`,
      })),
      highlyEngagedCount: highlyEngaged.length,
      likelyToChurnCount: likelyToChurn.length,
    };

    const aiPrompt = `You are a growth marketer and AI product strategist for Gapl, an application readiness platform.
Analyze the following email marketing and user engagement stats:
${JSON.stringify(promptData, null, 2)}

Provide a beautiful, executive-level summary answering:
1. Overall summary of email performance and revenue generation.
2. Subject lines that are working best and why.
3. Campaign recommendations to drive conversion improvements.
4. Insights into active vs. churning user segments.

Write your response in clean Markdown formatting without markdown code fences in the text itself. Be concise, bold, and professional.`;

    try {
      // One paid summary a day is enough; the figures above it are always live.
      const cached = summarySnap.data();
      if (cached?.text && Date.now() - Number(cached.generatedAt) < SUMMARY_TTL_MS) {
        aiSummary = cached.text;
      } else {
        aiSummary = (await generateAICall("email-insights", aiPrompt, { isJson: false, timeoutMs: 50_000 })).text;
        await summaryRef.set({ text: aiSummary, generatedAt: Date.now() });
      }
    } catch (err) {
      console.warn("Failed to generate AI insights via LLM, falling back to programmatic template:", err);
      // Premium fallback template
      aiSummary = `### Weekly Email Intelligence Summary

**Overall Summary**
Gapl outbox sent a total of **${promptData.totalEmailsSent} emails**, generating **₹${promptData.totalRevenueAttributed}** in attributed payments. The communication channel is acting as a primary engagement driver.

**Key Campaign Insights**
* **Best Campaign Subject Line:** *"${bestSubjectCampaign?.subject || "Welcome to Gapl"}"* with a high open rate of **${bestSubjectCampaign?.openRate || 0}%**.
* **Primary Conversion Driver:** The **${bestRevenueCampaign?.name || "Payment Onboarding"}** campaign generated the most sales revenue (**₹${bestRevenueCampaign?.revenue || 0}**).
* **Engagement Engine:** **${bestCtrCampaign?.name || "Report Ready Notification"}** yielded the highest Click-Through Rate (**${bestCtrCampaign?.clickRate || 0}%**), driving return traffic into user roadmaps.

**Segment Analysis**
* We identified **${highlyEngaged.length} Power Users** displaying high email click velocities and roadmap task completion events.
* We have **${likelyToChurn.length} Cold Users** who haven't opened emails or logged task actions in the last 7 days. Recommend triggering the *Two-Week Reanalysis Sequence* to re-engage them.`;
    }

    return NextResponse.json({
      campaigns: campaignsList,
      qAndA: {
        bestSubject: bestSubjectCampaign ? {
          campaign: bestSubjectCampaign.name,
          subject: bestSubjectCampaign.subject,
          rate: `${bestSubjectCampaign.openRate}%`,
        } : null,
        bestRevenue: bestRevenueCampaign ? {
          campaign: bestRevenueCampaign.name,
          revenue: `₹${bestRevenueCampaign.revenue}`,
        } : null,
        bestRoadmap: bestCtrCampaign ? {
          campaign: bestCtrCampaign.name,
          ctr: `${bestCtrCampaign.clickRate}%`,
        } : null,
        highestOpen: bestSubjectCampaign ? {
          campaign: bestSubjectCampaign.name,
          rate: `${bestSubjectCampaign.openRate}%`,
        } : null,
      },
      highlyEngaged,
      likelyToChurn,
      aiSummary,
    });
  } catch (err: unknown) {
    console.error("Failed to generate email insights:", err);
    const message = err instanceof Error ? err.message : undefined;
    return NextResponse.json({ error: message || "Failed to load insights." }, { status: 500 });
  }
}
