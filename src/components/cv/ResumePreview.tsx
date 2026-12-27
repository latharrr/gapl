"use client";

import { Mail, Phone, MapPin, Link2 } from "lucide-react";

export interface CVData {
  name: string;
  phone: string;
  location: string;
  email: string;
  linkedin: string;
  github: string;
  objective: string;
  education: { degree: string; institution: string; year: string; coursework: string }[];
  skills: { category: string; items: string }[];
  experience: { role: string; company: string; location: string; duration: string; bullets: string[] }[];
  projects: { name: string; description: string }[];
  activities: string[];
  atsScore: number;
  originalAtsScore: number;
  keywordsInjected: string[];
  bulletsImproved: number;
  topWin: string;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="cv-section mb-5">
      <h2 className="cv-h2" style={{
        fontSize: "10.5pt", fontWeight: 700, borderBottom: "1.5px solid #111",
        paddingBottom: "2px", marginBottom: "6px", letterSpacing: "0.06em",
        textTransform: "uppercase" as const,
      }}>
        {title}
      </h2>
      {children}
    </div>
  );
}

/**
 * The CV itself. `variant="print"` is the hidden copy that goes to the printer:
 * same markup and content, with the print stylesheet in CV_PRINT_CSS compacting
 * it so a full CV lands on one A4 page. The on-screen preview is untouched.
 */
export function ResumePreview({ cv, variant = "screen" }: { cv: CVData; variant?: "screen" | "print" }) {
  return (
    <div
      className={variant === "print" ? "cv-doc cv-compact" : "cv-doc"}
      style={{ fontFamily: "'Times New Roman', serif", fontSize: "10.5pt", lineHeight: 1.45, color: "#111" }}
    >
      {/* Header */}
      <div className="cv-head" style={{ textAlign: "center", borderBottom: "2px solid #111", paddingBottom: "10px", marginBottom: "14px" }}>
        <div className="cv-name" style={{ fontSize: "19pt", fontWeight: 700, letterSpacing: "0.04em", marginBottom: "5px" }}>{cv.name}</div>
        <div className="cv-contacts" style={{ display: "flex", flexWrap: "wrap" as const, justifyContent: "center", gap: "16px", fontSize: "9pt", color: "#444" }}>
          {cv.phone && <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><Phone size={9} />{cv.phone}</span>}
          {cv.location && <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><MapPin size={9} />{cv.location}</span>}
          {cv.email && <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><Mail size={9} />{cv.email}</span>}
          {cv.linkedin && <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><Link2 size={9} />{cv.linkedin.replace("https://", "")}</span>}
          {cv.github && <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><Link2 size={9} />{cv.github.replace("https://", "")}</span>}
        </div>
      </div>

      {cv.objective && (
        <Section title="Objective">
          <p className="cv-p" style={{ fontSize: "10pt", color: "#222" }}>{cv.objective}</p>
        </Section>
      )}

      {cv.education?.length > 0 && (
        <Section title="Education">
          {cv.education.map((ed, i) => (
            <div key={i} className="cv-item" style={{ marginBottom: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 700 }}>{ed.degree}</span>
                <span style={{ color: "#555" }}>{ed.year}</span>
              </div>
              <div className="cv-sub" style={{ color: "#444", fontSize: "10pt" }}>{ed.institution}</div>
              {ed.coursework && <div className="cv-note" style={{ fontSize: "9.5pt", color: "#666", marginTop: "2px" }}>Relevant Coursework: {ed.coursework}</div>}
            </div>
          ))}
        </Section>
      )}

      {cv.skills?.length > 0 && (
        <Section title="Skills">
          {/* Plain "Label: items" lines; tables are a common ATS parsing failure. */}
          {cv.skills.map((s, i) => (
            <p key={i} className="cv-skill" style={{ fontSize: "10pt", marginBottom: "3px", color: "#333" }}>
              <strong style={{ color: "#111" }}>{s.category}:</strong> {s.items}
            </p>
          ))}
        </Section>
      )}

      {cv.experience?.length > 0 && (
        <Section title="Experience">
          {cv.experience.map((exp, i) => (
            <div key={i} className="cv-item" style={{ marginBottom: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 700 }}>{exp.role}</span>
                <span style={{ color: "#555", fontSize: "10pt" }}>{exp.duration}</span>
              </div>
              <div className="cv-sub" style={{ display: "flex", justifyContent: "space-between", fontSize: "10pt" }}>
                <span style={{ color: "#444" }}>{exp.company}</span>
                <span style={{ color: "#555", fontStyle: "italic" }}>{exp.location}</span>
              </div>
              <ul className="cv-bullets" style={{ margin: "4px 0 0 18px", padding: 0 }}>
                {exp.bullets.map((b, j) => (
                  <li key={j} className="cv-bullet" style={{ fontSize: "10pt", color: "#333", marginBottom: "2px" }}>{b}</li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      )}

      {cv.projects?.length > 0 && (
        <Section title="Projects">
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {cv.projects.map((p, i) => (
              <li key={i} className="cv-project" style={{ marginBottom: "5px", fontSize: "10pt" }}>
                <span style={{ fontWeight: 700 }}>{p.name}. </span>
                <span style={{ color: "#333" }}>{p.description}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {cv.activities?.length > 0 && (
        <Section title="Extra-Curricular Activities">
          <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
            {cv.activities.map((a, i) => <li key={i} className="cv-activity" style={{ fontSize: "10pt", color: "#333", marginBottom: "2px" }}>{a}</li>)}
          </ul>
        </Section>
      )}
    </div>
  );
}

/**
 * Print styles for the hidden `#cv-print-target` copy.
 *
 * The target stays in normal document flow so a long CV can continue onto a
 * second page instead of being clipped; `@page { margin: 0 }` keeps browser
 * URL/date headers off the PDF and the target's own padding gives every page
 * its margin. The `.cv-compact` rules below tighten type, leading and section
 * spacing for paper — they only ever apply to the print copy, never to the
 * on-screen preview — and the page adds a fit zoom so the result is one page.
 */
export const CV_PRINT_CSS = `
  .cv-compact { font-size: 10pt !important; line-height: 1.26 !important; }
  .cv-compact .cv-head { padding-bottom: 6px !important; margin-bottom: 10px !important; }
  .cv-compact .cv-name { font-size: 17pt !important; margin-bottom: 3px !important; }
  .cv-compact .cv-contacts { font-size: 8.4pt !important; gap: 10px !important; }
  .cv-compact .cv-section { margin-bottom: 7px !important; }
  .cv-compact .cv-section + .cv-section { margin-top: 9px !important; }
  .cv-compact .cv-h2 { font-size: 9.8pt !important; padding-bottom: 1.5px !important; margin-bottom: 4px !important; }
  .cv-compact .cv-p { font-size: 9.8pt !important; }
  .cv-compact .cv-item { margin-bottom: 5px !important; }
  .cv-compact .cv-sub { font-size: 9.6pt !important; }
  .cv-compact .cv-note { font-size: 9pt !important; margin-top: 1px !important; }
  .cv-compact .cv-skill { font-size: 9.7pt !important; margin-bottom: 1.5px !important; }
  .cv-compact .cv-bullets { margin: 2px 0 0 12px !important; padding: 0 !important; list-style: none !important; counter-reset: none; }
  .cv-compact .cv-bullet { position: relative; padding-left: 9px !important; }
  .cv-compact .cv-bullet::before { content: "\\2022"; position: absolute; left: 0; }
  .cv-compact .cv-bullet { font-size: 9.7pt !important; margin-bottom: 1px !important; }
  .cv-compact .cv-project { font-size: 9.7pt !important; margin-bottom: 2px !important; }
  .cv-compact .cv-activity { font-size: 9.7pt !important; margin-bottom: 1px !important; }

  @media print {
    html, body { background: white !important; margin: 0 !important; padding: 0 !important; }
    body * { visibility: hidden; }
    #cv-print-target, #cv-print-target * { visibility: visible; }
    #cv-print-target {
      display: block !important;
      position: static;
      box-sizing: border-box;
      padding: 10mm 11mm;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
      background: white;
      font-family: 'Times New Roman', serif;
    }
    #cv-print-target h2 { break-after: avoid; }
    #cv-print-target li, #cv-print-target p { break-inside: avoid; }
    @page { margin: 0; size: A4; }
  }
`;
