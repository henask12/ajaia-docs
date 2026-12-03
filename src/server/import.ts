import { badRequest } from "./errors";
import { escapeHtml, sanitizeDocHtml } from "./sanitize";

export const IMPORT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const IMPORT_EXTENSIONS = [".txt", ".md", ".markdown", ".docx"] as const;

export type ImportResult = { title: string; html: string };

function extensionOf(name: string) {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i).toLowerCase();
}

function titleFrom(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return (base || "Imported document").slice(0, 200);
}

function textToHtml(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * Convert an uploaded file into sanitized editor HTML.
 * Supported: .txt, .md/.markdown, .docx. Everything else is rejected.
 */
export async function convertUpload(name: string, bytes: Uint8Array): Promise<ImportResult> {
  const ext = extensionOf(name);
  if (!(IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    throw badRequest(`Unsupported file type "${ext || name}". Upload a .txt, .md or .docx file.`);
  }
  if (bytes.byteLength === 0) throw badRequest("That file is empty");
  if (bytes.byteLength > IMPORT_MAX_BYTES) throw badRequest("File is larger than 2 MB");

  let html: string;
  if (ext === ".docx") {
    const mammoth = await import("mammoth");
    try {
      const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
      html = result.value;
    } catch {
      throw badRequest("Couldn't read that .docx file — is it a valid Word document?");
    }
  } else {
    const text = new TextDecoder("utf-8").decode(bytes);
    if (ext === ".txt") {
      html = textToHtml(text);
    } else {
      const { marked } = await import("marked");
      html = await marked.parse(text, { gfm: true });
    }
  }

  const clean = sanitizeDocHtml(html);
  if (!clean.replace(/<[^>]+>/g, "").trim()) throw badRequest("No readable text found in that file");
  // Prefer the document's own leading H1 as its title; fall back to the filename.
  const heading = /^\s*<h1>(.*?)<\/h1>/i.exec(clean)?.[1]?.replace(/<[^>]+>/g, "").trim();
  return { title: heading ? heading.slice(0, 200) : titleFrom(name), html: clean };
}
