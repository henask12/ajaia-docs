import TurndownService from "turndown";
import { escapeHtml } from "./sanitize";

export type ExportFormat = "md" | "html";

function markdownConverter() {
  const td = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
  });
  // Markdown has no underline or highlight; inline HTML keeps them where renderers allow it.
  td.addRule("underline", { filter: ["u"], replacement: (text) => `<u>${text}</u>` });
  td.addRule("highlight", { filter: ["mark"], replacement: (text) => `==${text}==` });
  td.addRule("strike", { filter: ["s", "del"], replacement: (text) => `~~${text}~~` });
  // Turndown pads list markers to 4 columns ("-   item"); use the conventional single space.
  td.addRule("listItem", {
    filter: "li",
    replacement(content, node) {
      const li = node as HTMLElement;
      const parent = li.parentNode as HTMLElement;
      let marker = "- ";
      if (parent.nodeName === "OL") {
        const start = Number(parent.getAttribute("start") ?? 1);
        marker = `${start + Array.prototype.indexOf.call(parent.children, li)}. `;
      }
      // Tiptap wraps each item in <p>, which Turndown ends with blank lines; keep lists tight.
      const body = content
        .replace(/^\n+/, "")
        .replace(/\s+$/, "")
        .replace(/\n/gm, `\n${" ".repeat(marker.length)}`);
      return marker + body + (li.nextSibling ? "\n" : "");
    },
  });
  return td;
}

export function toMarkdown(title: string, html: string): string {
  const body = markdownConverter().turndown(html).trim();
  // Don't repeat the title if the document already opens with it as an H1.
  const startsWithTitle = body.toLowerCase().startsWith(`# ${title.toLowerCase()}`);
  return `${startsWithTitle ? "" : `# ${title}\n\n`}${body}\n`;
}

/** A standalone, styled HTML file (opens in any browser; Word and Google Docs can import it). */
export function toHtmlFile(title: string, html: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body { font: 16px/1.7 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2330; max-width: 720px; margin: 48px auto; padding: 0 24px; }
  h1, h2, h3 { line-height: 1.25; } blockquote { border-left: 3px solid #8b5cf6; margin-left: 0; padding-left: 1em; color: #555; }
  code { background: #f2f0fb; padding: .1em .35em; border-radius: 4px; } pre { background: #f6f6f9; padding: 1em; border-radius: 8px; overflow-x: auto; }
  mark { background: #fde68a; }
</style>
</head>
<body>
${html}
</body>
</html>
`;
}

/** Safe ASCII filename from a document title. */
export function exportFilename(title: string, format: ExportFormat): string {
  const slug =
    title
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase()
      .slice(0, 80) || "document";
  return `${slug}.${format}`;
}
