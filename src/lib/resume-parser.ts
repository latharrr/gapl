function extension(fileName: string) {
  const index = fileName.lastIndexOf(".");
  return index >= 0 ? fileName.slice(index).toLowerCase() : "";
}

export function validateResumeContent(text: string): { isResume: boolean; reason: string } {
  const lower = text.toLowerCase();
  if (text.trim().length < 100) return { isResume: false, reason: "Content is too short to be a resume." };

  const signals = [
    "experience", "education", "skills", "projects", "internship", "summary",
    "achievements", "certifications", "curriculum vitae", "resume", "cgpa",
    "gpa", "b.tech", "b.e.", "b.sc", "bachelor", "master", "degree",
    "university", "college", "linkedin", "github",
  ];
  const negatives = [
    "chapter ", "table of contents", "doi:", "restaurant", "menu item",
    "invoice", "receipt", "total amount due", "purchase order", "bibliography",
  ];

  const signalCount = signals.filter((signal) => lower.includes(signal)).length;
  const negativeCount = negatives.filter((signal) => lower.includes(signal)).length;

  // Negative keywords only mark junk when resume structure is also weak. A real
  // resume can mention invoices, receipts, menus or purchase orders as project
  // work; those still carry strong resume signals, so the keyword match alone
  // must not reject them.
  if (negativeCount >= 2 && signalCount < 5) {
    return { isResume: false, reason: "This looks like a different kind of document (like a receipt or invoice). Please upload a valid resume." };
  }
  if (signalCount < 3) {
    return { isResume: false, reason: "This does not look like a resume. Include sections such as education, skills, projects, or experience." };
  }
  return { isResume: true, reason: "" };
}

export async function extractText(file: File): Promise<string> {
  if (file.type === "text/plain" || extension(file.name) === ".txt") return file.text();
  const { extractText: unpdfExtract } = await import("unpdf");
  const { text } = await unpdfExtract(new Uint8Array(await file.arrayBuffer()), { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "text/plain"]);
const ALLOWED_EXTENSIONS = new Set([".pdf", ".txt"]);

/** Checks an uploaded resume and reads its text. `error` is safe to show to the user. */
export async function readResumeFile(file: File): Promise<{ text: string; error?: undefined } | { text?: undefined; error: string }> {
  if (file.size > MAX_FILE_SIZE) return { error: "File is too large. Upload a resume under 5 MB." };
  if (!ALLOWED_MIME_TYPES.has(file.type) && !ALLOWED_EXTENSIONS.has(extension(file.name))) {
    return { error: "Upload a PDF or TXT resume. For DOCX files, paste the resume text." };
  }
  try {
    return { text: await extractText(file) };
  } catch {
    return { error: "Could not read the file. If it is scanned, paste your resume text instead." };
  }
}
