import { PDFParse } from "pdf-parse";

export interface ExtractedPdfPage {
  pdf_page: number;
  text: string;
}

export async function extractPdfPages(buffer: Buffer): Promise<ExtractedPdfPage[]> {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const pages = result.pages.map((page) => ({
      pdf_page: page.num,
      text: page.text || "",
    }));

    if (pages.length === 0 || pages.some((page, index) => page.pdf_page !== index + 1)) {
      throw new Error("PDF parser returned invalid physical page numbering.");
    }

    return pages;
  } finally {
    await parser.destroy();
  }
}
