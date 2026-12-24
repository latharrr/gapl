"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-fetch";
import { trackEvent } from "@/lib/analytics";
import { createProgressSaver, type ProgressSaver } from "@/lib/progress-saver";

const DEFAULT_TARGET = 88;
const NONE: ReadonlySet<string> = new Set();

function showError(message: string) {
  void import("react-hot-toast").then(({ default: toast }) => toast.error(message));
}

/** The ticked tasks of one report's roadmap, loaded from and saved to the account. */
export function useRoadmapProgress(reportId: string | null) {
  const [completedTasks, setCompletedTasks] = useState(NONE);
  const [targetReadiness, setTargetReadiness] = useState(DEFAULT_TARGET);
  const saverRef = useRef<ProgressSaver | null>(null);

  useEffect(() => {
    if (!reportId) return;
    let active = true;
    const url = `/api/roadmaps/${encodeURIComponent(reportId)}`;

    const saver = createProgressSaver(
      async (tasks) => {
        const res = await authFetch(url, { method: "PATCH", body: JSON.stringify({ completedTasks: tasks }) });
        if (!res.ok) throw new Error(`Saving progress failed with ${res.status}`);
      },
      (tasks) => {
        if (active) setCompletedTasks(tasks);
      },
      (err) => {
        console.error("Failed to save progress:", err);
        if (active) showError("Couldn't save that. Check your connection and try again.");
      }
    );
    saverRef.current = saver;

    const load = async () => {
      try {
        const res = await authFetch(url);
        if (!res.ok) throw new Error(`Loading progress failed with ${res.status}`);
        const { roadmap } = await res.json();
        if (!active) return;
        setTargetReadiness(roadmap.targetReadiness || DEFAULT_TARGET);
        saver.load(Array.isArray(roadmap.completedTasks) ? roadmap.completedTasks : []);
      } catch (err) {
        console.error("Error loading roadmap progress:", err);
      }
    };
    void load();

    return () => {
      active = false;
    };
  }, [reportId]);

  const toggleTask = useCallback((taskId: string) => {
    const next = saverRef.current?.toggle(taskId);
    if (!next) {
      showError("Your progress hasn't loaded yet. Reload the page and try again.");
      return;
    }
    if (!next.has(taskId)) return;
    void trackEvent("task_completed");
    if (next.size === 1) void trackEvent("roadmap_started");
  }, []);

  return { completedTasks, targetReadiness, toggleTask };
}
