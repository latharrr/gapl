import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAnalysisPayload } from "../src/lib/analysis-validation.ts";
import { cleanCvDocument, validateCvResult } from "../src/lib/cv-validation.ts";

const analysis = () => ({
  atsScore: 61.4, readiness: 0,
  recruiterVerdict: { verdict: "Maybe", confidence: 140, reason: "r", strongestSignal: "s", topGap: "g", whatWouldChangeDecision: "w" },
  readinessBreakdown: Object.fromEntries(["skillMatch", "projectComplexity", "deploymentEvidence", "teamCollaboration"].map((k) => [k, { score: 50 }])),
  careerGaps: [{ skill: "Docker", currentLevel: "None", priority: "High", recommendedProject: "p", difficulty: "Easy", estimatedWeeks: 2, expectedReadinessAfter: 70 }],
  roadmap: [{ week: 1, title: "t", description: "d", tasks: ["a"], milestone: "m" }],
});

test("a good analysis passes, with scores rounded and clamped", () => {
  const result = validateAnalysisPayload(analysis());
  assert.deepEqual([result.atsScore, result.readiness, result.recruiterVerdict.confidence], [61, 0, 100]);
});

test("an analysis without a known verdict or a roadmap is refused", () => {
  assert.throws(() => validateAnalysisPayload({ ...analysis(), recruiterVerdict: { ...analysis().recruiterVerdict, verdict: "Hire" } }));
  assert.throws(() => validateAnalysisPayload({ ...analysis(), roadmap: [] }));
});

test("a posted CV with wrong field types is cleaned instead of crashing the email", () => {
  const cv = cleanCvDocument({ name: " Asha ", linkedin: 7, experience: [{ role: "SDE", bullets: "oops" }, null], skills: "x" });
  assert.equal(cv.name, "Asha");
  assert.equal(cv.linkedin, "");
  assert.deepEqual(cv.experience[0].bullets, []);
  assert.deepEqual([cv.experience.length, cv.skills.length], [1, 0]);
  assert.throws(() => cleanCvDocument({ name: "" }));
  assert.throws(() => validateCvResult({ name: "Asha" }), /invalid ATS score/);
});
