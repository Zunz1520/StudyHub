import assert from "node:assert/strict";
import {
  analyzeAndValidateExtractedContent,
  buildMetadataAwareChunks,
} from "../contentPipeline";
import { extractPdfPages } from "../pdfExtraction";

function createPdfFixture(pageTexts: string[]): Buffer {
  const firstPageObjectId = 3;
  const fontObjectId = firstPageObjectId + pageTexts.length * 2;
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageTexts
      .map((_, index) => `${firstPageObjectId + index * 2} 0 R`)
      .join(" ")}] /Count ${pageTexts.length} >>`,
  ];

  pageTexts.forEach((text, index) => {
    const pageObjectId = firstPageObjectId + index * 2;
    const contentObjectId = pageObjectId + 1;
    const escapedText = text.replace(/([\\()])/g, "\\$1");
    const stream = text
      ? `BT /F1 14 Tf 50 700 Td (${escapedText}) Tj ET`
      : "";
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`
    );
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

async function testRealParserReturnsPhysicalPages(): Promise<void> {
  const pages = await extractPdfPages(
    createPdfFixture(["Cover page", "", "Chapter content"])
  );
  assert.deepEqual(
    pages.map((page) => page.pdf_page),
    [1, 2, 3]
  );
  assert.match(pages[0].text, /Cover page/);
  assert.equal(pages[1].text.trim(), "");
  assert.match(pages[2].text, /Chapter content/);
}

async function testMalformedPdfIsRejected(): Promise<void> {
  await assert.rejects(extractPdfPages(Buffer.from("not a PDF")));
}

async function testEmptyPdfIsNotAcceptedAsExtractableContent(): Promise<void> {
  const pages = await extractPdfPages(createPdfFixture([""]));
  const quality = analyzeAndValidateExtractedContent({
    title: "Empty PDF",
    rawText: pages.map((page) => page.text).join("\n"),
    pages,
  });
  assert.equal(quality.qualityPassed, false);
  assert.equal(quality.isMetadataOnly, true);
  assert.ok(quality.issues.some((issue) => issue.code === "EMPTY_CONTENT"));
}

function testPageProvenanceNormalizationAndChunks(): void {
  const first = "This is the beginning of a section that continues on the next page.";
  const second = "The continuation adds another meaningful part of the same section.";
  const quality = analyzeAndValidateExtractedContent({
    title: "Test",
    rawText: `${first}\n\n${second}`,
    pages: [
      { pdf_page: 1, text: first, printed_page: "12" },
      { pdf_page: 2, text: second, printed_page: "iv" },
      { pdf_page: 3, text: "# Appendix", printed_page: "A-3" },
      { pdf_page: 4, text: "# Unknown printed page" },
    ],
  });

  const spanningSection = quality.normalizedSections.find((section) =>
    section.content.includes("continuation")
  );
  assert.ok(spanningSection);
  assert.equal(spanningSection.pdf_page, 1);
  assert.equal(spanningSection.printed_page, "12");
  assert.deepEqual(
    spanningSection.page_provenance.pages.map((page) => page.pdf_page),
    [1, 2]
  );
  assert.deepEqual(
    spanningSection.page_provenance.pages.map((page) => page.printed_page),
    ["12", "iv"]
  );
  assert.deepEqual(
    spanningSection.page_provenance.pages.map((page) => [page.raw_start, page.raw_end]),
    [[0, first.length], [0, second.length]]
  );
  assert.equal(quality.normalizedSections[1].printed_page, "A-3");
  assert.equal(quality.normalizedSections[2].printed_page, null);

  const chunks = buildMetadataAwareChunks(
    [spanningSection],
    { subject: "Toán học", grade: 10 },
    300,
    0
  );
  assert.equal(chunks.length, 1);
  assert.deepEqual(
    chunks[0].metadata.page_provenance.pages.map((page) => page.pdf_page),
    [1, 2]
  );
}

await testRealParserReturnsPhysicalPages();
await testMalformedPdfIsRejected();
await testEmptyPdfIsNotAcceptedAsExtractableContent();
testPageProvenanceNormalizationAndChunks();
console.info("PDF extraction and page provenance tests passed.");
