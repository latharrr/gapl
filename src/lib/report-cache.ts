import type { AnalysisResult } from "@/types/analysis";

// The last analysis is cached in this tab so the report opens instantly. It is
// tagged with its owner's uid so another account on the same tab never sees it.
const KEY = "gapl_last_report";

export function cacheLastReport(uid: string, report: AnalysisResult) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ uid, report }));
  } catch { /* storage full or blocked */ }
}

export function readLastReport(uid: string | null | undefined): AnalysisResult | null {
  if (!uid) return null;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(KEY) || "null");
    return parsed?.uid === uid && parsed.report ? (parsed.report as AnalysisResult) : null;
  } catch {
    return null;
  }
}

export function clearLastReport() {
  try {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem("gapl_report_id"); // written by older builds
  } catch { /* ignore */ }
}
