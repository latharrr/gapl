/**
 * One-page A4 PDF for the CV the builder produced.
 *
 * Vercel's runtime has no browser, so the emailed CV is typeset here instead of
 * being printed from the HTML: the same sections, in the same order and type as
 * the preview, measured with Times metrics and shrunk until it fits one A4 page.
 */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 31.2; // ~11mm
const MARGIN_Y = 28.4; // ~10mm
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const CONTENT_H = PAGE_H - MARGIN_Y * 2;

/** Advance widths per 1000 units, characters 32..126, for Times Roman/Bold/Italic. */
const ASCII_W = {
  R: [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541],
  B: [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520],
  I: [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541],
};

/** Widths for the two non-ASCII glyphs this file emits, plus a default. */
const EXTRA_W = { "\u2022": 350, "\u00b7": 250 };
const DEFAULT_W = 500;

const FONT_IDS = { R: "F1", B: "F2", I: "F3" };

function charWidth(ch, font) {
  const code = ch.charCodeAt(0);
  if (code >= 32 && code <= 126) return ASCII_W[font][code - 32];
  if (EXTRA_W[ch] !== undefined) return EXTRA_W[ch];
  return DEFAULT_W;
}

function textWidth(text, font, size) {
  let total = 0;
  for (const ch of text) total += charWidth(ch, font);
  return (total / 1000) * size;
}

/** Typographic characters WinAnsi can carry get folded to plain ASCII. */
const FOLD = {
  "\u2018": "'", "\u2019": "'", "\u201a": ",", "\u201b": "'",
  "\u201c": '"', "\u201d": '"', "\u201e": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2011": "-",
  "\u2026": "...", "\u00a0": " ", "\u2009": " ", "\u202f": " ",
  "\u20b9": "Rs.", "\u2192": "->", "\u00d7": "x", "\u00b0": " deg",
  "\u00ad": "", "\u200b": "",
};

function clean(value) {
  let out = "";
  for (const ch of String(value == null ? "" : value)) {
    const code = ch.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13) { out += " "; continue; }
    if (code < 32) continue;
    if (code >= 32 && code <= 126) { out += ch; continue; }
    if (FOLD[ch] !== undefined) { out += FOLD[ch]; continue; }
    if (EXTRA_W[ch] !== undefined) { out += ch; continue; }
    out += "?";
  }
  return out.replace(/\s+/g, " ").trim();
}

/** PDF literal string: escape delimiters and encode the two non-ASCII glyphs. */
function pdfString(text) {
  let out = "";
  for (const ch of text) {
    if (ch === "\\" || ch === "(" || ch === ")") out += "\\" + ch;
    else if (ch === "\u2022") out += "\\225";
    else if (ch === "\u00b7") out += "\\267";
    else if (ch.charCodeAt(0) < 127) out += ch;
    else out += "?";
  }
  return "(" + out + ")";
}

function n(value) {
  return (Math.round(value * 100) / 100).toString();
}

/** Splits text into words that keep their font, so a bold lead-in can wrap. */
function words(segments) {
  const out = [];
  for (const seg of segments) {
    const parts = clean(seg.text).split(" ").filter(Boolean);
    parts.forEach((word) => {
      out.push({ word: (out.length ? " " : "") + word, font: seg.font || "R" });
    });
  }
  return out;
}

/** Greedy wrap of styled words into lines that fit maxWidth. */
function wrapSegments(segments, font, size, maxWidth) {
  const lines = [];
  let line = [];
  let width = 0;
  for (const item of words(segments)) {
    const w = textWidth(item.word, item.font || font, size);
    if (line.length && width + w > maxWidth) {
      lines.push(line);
      line = [];
      width = 0;
      item.word = item.word.replace(/^ /, "");
    }
    line.push(item);
    width += textWidth(item.word, item.font || font, size);
  }
  if (line.length) lines.push(line);
  return lines;
}

function layout(cv, s) {
  const ops = [];
  const size = (v) => v * s;
  const BODY = size(10.6);
  const LEAD = size(13);
  const top = PAGE_H - MARGIN_Y;
  let y = top;

  let lowest = y;
  const text = (str, x, baseline, font, fontSize, gray) => {
    const value = clean(str);
    if (!value) return;
    if (baseline < lowest) lowest = baseline;
    ops.push(`BT /${FONT_IDS[font]} ${n(fontSize)} Tf ${n(gray)} g 1 0 0 1 ${n(x)} ${n(baseline)} Tm ${pdfString(value)} Tj ET`);
  };
  const right = (str, rightX, baseline, font, fontSize, gray) => {
    const value = clean(str);
    if (!value) return;
    text(value, rightX - textWidth(value, font, fontSize), baseline, font, fontSize, gray);
  };
  const center = (str, baseline, font, fontSize, gray) => {
    const value = clean(str);
    if (!value) return;
    text(value, (PAGE_W - textWidth(value, font, fontSize)) / 2, baseline, font, fontSize, gray);
  };
  const rule = (baseline, thickness, gray) => {
    ops.push(`q ${n(gray)} G ${n(thickness)} w ${n(MARGIN_X)} ${n(baseline)} m ${n(PAGE_W - MARGIN_X)} ${n(baseline)} l S Q`);
  };

  // Header
  const nameSize = Math.min(size(16), (CONTENT_W / Math.max(textWidth(cv.name || "", "B", 16), 1)) * 16);
  center(cv.name || "", y - nameSize * 0.92, "B", nameSize, 0.07);
  y -= nameSize * 0.92 + size(11);

  const contactBits = [cv.phone, cv.location, cv.email, (cv.linkedin || "").replace(/^https?:\/\//, ""), (cv.github || "").replace(/^https?:\/\//, "")]
    .map(clean)
    .filter(Boolean);
  if (contactBits.length) {
    const joined = contactBits.join("  \u00b7  ");
    let contactSize = size(8.8);
    while (contactSize > size(6.6) && textWidth(joined, "R", contactSize) > CONTENT_W) contactSize -= 0.2;
    center(joined, y, "R", contactSize, 0.27);
    y -= size(9);
  }
  rule(y, size(1.2), 0.07);
  y -= size(9);

  const section = (title, draw) => {
    y -= size(13);
    const heading = clean(title).toUpperCase();
    text(heading, MARGIN_X, y, "B", size(10.1), 0.07);
    rule(y - size(2.6), size(0.7), 0.07);
    y -= size(8.5) + BODY * 0.92;
    draw();
  };

  const paragraph = (segments, opts = {}) => {
    const indent = opts.indent || 0;
    const lines = wrapSegments(segments, "R", BODY, CONTENT_W - indent);
    for (const line of lines) {
      let x = MARGIN_X + indent;
      for (const item of line) {
        text(item.word, x, y, item.font || "R", BODY, opts.gray == null ? 0.2 : opts.gray);
        x += textWidth(item.word, item.font || "R", BODY);
      }
      y -= LEAD;
    }
  };

  const bullet = (value) => {
    const indent = size(11);
    text("\u2022", MARGIN_X + size(1), y, "R", BODY, 0.2);
    paragraph([{ text: value, font: "R" }], { indent, gray: 0.2 });
  };

  const twoCol = (left, rightText, leftFont, rightFont, leftGray, rightGray) => {
    const rightWidth = rightText ? textWidth(rightText, rightFont, BODY) + size(8) : 0;
    const lines = wrapSegments([{ text: left, font: leftFont }], leftFont, BODY, CONTENT_W - rightWidth);
    lines.forEach((line, i) => {
      let x = MARGIN_X;
      for (const item of line) {
        text(item.word, x, y, item.font || leftFont, BODY, leftGray);
        x += textWidth(item.word, item.font || leftFont, BODY);
      }
      if (i === 0 && rightText) right(rightText, PAGE_W - MARGIN_X, y, rightFont, BODY, rightGray);
      y -= LEAD;
    });
  };

  if (clean(cv.objective)) {
    section("Objective", () => paragraph([{ text: cv.objective, font: "R" }], { gray: 0.13 }));
  }

  if (cv.education && cv.education.length) {
    section("Education", () => {
      cv.education.forEach((ed, i) => {
        if (i) y -= size(3);
        twoCol(ed.degree, ed.year, "B", "R", 0.07, 0.33);
        if (clean(ed.institution)) { text(clean(ed.institution), MARGIN_X, y, "R", BODY, 0.27); y -= LEAD; }
        if (clean(ed.coursework)) {
          paragraph([{ text: "Relevant Coursework: ", font: "B" }, { text: ed.coursework, font: "R" }], { gray: 0.4 });
        }
      });
    });
  }

  if (cv.skills && cv.skills.length) {
    section("Skills", () => {
      cv.skills.forEach((sk, i) => {
        if (i) y -= size(1.5);
        paragraph([{ text: `${clean(sk.category)}: `, font: "B" }, { text: sk.items, font: "R" }], { gray: 0.2 });
      });
    });
  }

  if (cv.experience && cv.experience.length) {
    section("Experience", () => {
      cv.experience.forEach((exp, i) => {
        if (i) y -= size(5);
        twoCol(exp.role, exp.duration, "B", "R", 0.07, 0.33);
        twoCol(exp.company, exp.location, "R", "I", 0.27, 0.33);
        (exp.bullets || []).forEach((b) => bullet(b));
      });
    });
  }

  if (cv.projects && cv.projects.length) {
    section("Projects", () => {
      cv.projects.forEach((p, i) => {
        if (i) y -= size(2.5);
        paragraph([{ text: `${clean(p.name)}. `, font: "B" }, { text: p.description, font: "R" }], { gray: 0.2 });
      });
    });
  }

  if (cv.activities && cv.activities.length) {
    section("Extra-Curricular Activities", () => {
      cv.activities.forEach((a) => bullet(a));
    });
  }

  return { ops, height: top - lowest + BODY * 0.28 };
}

/**
 * Lays the CV out, sizing type and spacing so the page is used: it grows into
 * spare room and shrinks when the CV would run past one page.
 */
export function buildCvPdf(cv) {
  // Wrapping moves in steps, so the tallest scale that still fits is found by
  // bisection rather than by scaling from a single measurement.
  let low = 0.55;
  let high = 1.18;
  let best = { scale: low, result: layout(cv, low) };
  for (let i = 0; i < 12; i += 1) {
    const mid = (low + high) / 2;
    const attempt = layout(cv, mid);
    if (attempt.height <= CONTENT_H) {
      best = { scale: mid, result: attempt };
      low = mid;
    } else {
      high = mid;
    }
  }
  const result = best.result;
  const content = result.ops.join("\n");
  return assemble(content, `${clean(cv.name)} - CV`);
}

/** Wraps the content stream in a minimal single-page PDF. */
function assemble(content, title) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>",
    `<< /Title ${pdfString(title)} /Producer (Gapl) >>`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

/** File name for the attached CV, e.g. "Deepanshu_Lathar_CV.pdf". */
export function cvFileName(cv) {
  const base = clean(cv && cv.name).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `${base || "CV"}_CV.pdf`;
}
