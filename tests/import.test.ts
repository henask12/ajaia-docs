import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { convertUpload } from "@/server/import";

const enc = (s: string) => new TextEncoder().encode(s);

/** Build a minimal but valid .docx in memory. */
async function makeDocx(bodyXml: string) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`,
  );
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
}

describe("file import", () => {
  it("turns plain text paragraphs into escaped HTML", async () => {
    const res = await convertUpload("meeting_notes.txt", enc("Hello <team>\nline two\n\nSecond para"));
    expect(res.title).toBe("meeting notes");
    expect(res.html).toBe("<p>Hello &lt;team&gt;<br />line two</p><p>Second para</p>");
  });

  it("converts markdown headings, emphasis and lists", async () => {
    const res = await convertUpload("spec.md", enc("# Launch Spec\n\nSome **bold** and *italic*.\n\n- a\n- b\n\n1. one"));
    expect(res.title).toBe("Launch Spec"); // leading H1 wins over the filename
    expect(res.html).toContain("<h1>Launch Spec</h1>");
    expect(res.html).toContain("<strong>bold</strong>");
    expect(res.html).toContain("<em>italic</em>");
    expect(res.html).toMatch(/<ul>\s*<li>a<\/li>/);
    expect(res.html).toContain("<ol>");
  });

  it("converts a .docx with bold text", async () => {
    const bytes = await makeDocx(
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold intro</w:t></w:r><w:r><w:t xml:space="preserve"> then plain</w:t></w:r></w:p>`,
    );
    const res = await convertUpload("Brief.docx", bytes);
    expect(res.title).toBe("Brief");
    expect(res.html).toBe("<p><strong>Bold intro</strong> then plain</p>");
  });

  it("strips scripts from markdown", async () => {
    const res = await convertUpload("x.md", enc("hi <script>alert(1)</script>"));
    expect(res.html).not.toContain("script");
  });

  it.each([
    ["photo.png", enc("x"), /Unsupported file type/],
    ["empty.txt", new Uint8Array(), /empty/],
    ["big.txt", new Uint8Array(2 * 1024 * 1024 + 1), /larger than 2 MB/],
    ["broken.docx", enc("not a zip"), /valid Word document/],
  ])("rejects %s", async (name, bytes, message) => {
    const err = await convertUpload(name, bytes).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.message).toMatch(message);
  });
});
