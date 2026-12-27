import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCvPdf, cvFileName } from "../src/lib/cv-pdf.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const base = {
  name: "Deepanshu Lathar",
  phone: "+91 8221016809",
  location: "Phagwara, India",
  email: "deepanshu@143.lat",
  linkedin: "linkedin.com/in/deepanshulathar",
  github: "github.com/latharrr",
  objective: "B.Tech Computer Science student seeking an SDE Intern role, with hands-on experience shipping production tools.",
  education: [{ degree: "B.Tech, Computer Science and Engineering", institution: "Lovely Professional University", year: "2024 - 2028", coursework: "Data Structures, Databases" }],
  skills: [{ category: "Languages", items: "TypeScript, JavaScript, Python, SQL" }],
  experience: [{ role: "Founder's Office Intern", company: "PicaPool", location: "Delhi", duration: "Jul 2025 - Present", bullets: ["Shipped 15+ internal tools.", "Built a matching app."] }],
  projects: [{ name: "Gapl", description: "Resume intelligence SaaS." }],
  activities: ["Certifications: Scaler Young Innovator"],
};

const text = (bytes) => Buffer.from(bytes).toString("latin1");

test("builds a single A4 page", () => {
  const pdf = text(buildCvPdf(base));
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /%%EOF\s*$/);
  assert.equal((pdf.match(/\/Type \/Page[^s]/g) || []).length, 1);
  assert.match(pdf, /\/MediaBox \[0 0 595\.28 841\.89\]/);
});

test("keeps the CV text and escaping intact", () => {
  const pdf = text(buildCvPdf(base));
  assert.match(pdf, /Deepanshu Lathar/);
  assert.match(pdf, /Founder's/);
  assert.match(pdf, /PicaPool/);
  assert.match(pdf, /TypeScript,/);
});

test("a long CV still fits one page", () => {
  const bullet = "Built and shipped a production feature that measurably improved a business metric for the team.";
  const long = {
    ...base,
    skills: Array.from({ length: 8 }, (_, i) => ({ category: `Group ${i}`, items: `${bullet} ${bullet}` })),
    experience: Array.from({ length: 6 }, () => ({ ...base.experience[0], bullets: Array.from({ length: 6 }, () => bullet) })),
    projects: Array.from({ length: 5 }, (_, i) => ({ name: `Project ${i}`, description: `${bullet} ${bullet} ${bullet}` })),
    activities: Array.from({ length: 6 }, () => "Certifications: a long list of certificates earned over the years."),
  };
  const pdf = text(buildCvPdf(long));
  assert.equal((pdf.match(/\/Type \/Page[^s]/g) || []).length, 1);
});

test("folds characters the PDF fonts cannot carry", () => {
  const pdf = text(buildCvPdf({ ...base, objective: "Curly \u201cquotes\u201d and a rupee sign \u20b9 1,000 \u2014 plus \u2022 a dot." }));
  assert.doesNotMatch(pdf, /\u20b9/);
  assert.match(pdf, /\(Curly/);
  assert.match(pdf, /Rs\./);
  assert.match(pdf, /\\225/);
});

test("names the attachment after the candidate", () => {
  assert.equal(cvFileName(base), "Deepanshu_Lathar_CV.pdf");
  assert.equal(cvFileName({ name: "  " }), "CV_CV.pdf");
});

test("the email route attaches the PDF instead of only HTML", () => {
  const route = read("src/app/api/cv-builder/email/route.ts");
  assert.match(route, /buildCvPdf\(cv\)/);
  assert.match(route, /attachments:/);
  assert.match(route, /contentType: "application\/pdf"/);
});

test("the print stylesheet fits one A4 page", () => {
  const preview = read("src/components/cv/ResumePreview.tsx");
  assert.match(preview, /@page \{ margin: 0; size: A4; \}/);
  assert.match(preview, /cv-compact/);
});
