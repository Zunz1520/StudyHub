import assert from "node:assert/strict";
import {
  analyzePdfIntoLesson,
  PdfLessonAnalysisFailure,
} from "../pdfLessonAnalysis";
import type { DocumentExtractionPersistencePayload } from "../extractionService";

const extraction: DocumentExtractionPersistencePayload = {
  extracted_text:
    "Hàm số mô tả quan hệ giữa hai đại lượng. Với mỗi giá trị x thuộc tập xác định, hàm số tương ứng một giá trị y. Đồ thị biểu diễn các cặp giá trị trên mặt phẳng tọa độ.",
  normalized_text:
    "Hàm số mô tả quan hệ giữa hai đại lượng. Với mỗi giá trị x thuộc tập xác định, hàm số tương ứng một giá trị y. Đồ thị biểu diễn các cặp giá trị trên mặt phẳng tọa độ.",
  character_count: 200,
  normalized_sections: [
    {
      index: 1,
      kind: "paragraph",
      content: "Hàm số mô tả quan hệ giữa hai đại lượng và đồ thị biểu diễn các cặp giá trị.",
      pdf_page: 4,
      printed_page: "12",
      raw_start: 0,
      raw_end: 74,
      page_provenance: {
        version: 1,
        pages: [{ pdf_page: 4, printed_page: "12", raw_start: 0, raw_end: 74 }],
      },
    },
  ],
  quality_report: {
    qualityPassed: true,
    isMetadataOnly: false,
    issues: [],
    metrics: {
      charCount: 200,
      wordCount: 30,
      lineCount: 3,
      headingCount: 0,
      paragraphCount: 1,
      formulaCount: 0,
      tableCount: 0,
      replacementCharCount: 0,
      replacementCharRatio: 0,
      duplicateLineRatio: 0,
    },
  },
  extraction_method: "pdf-parse",
  extraction_version: "2.0",
  page_count: 5,
  pipeline_status: "APPROVED",
  quality_passed: true,
  content_hash: "test-hash",
  rejection_reason: null,
  result_metadata: {
    extractionMethod: "pdf-parse",
    pageCount: 5,
    characterCount: 171,
    pipelineStatus: "APPROVED",
  },
};

const validResponse = {
  title: "Khái niệm hàm số",
  learning_objectives: ["Nêu được khái niệm hàm số."],
  theory_sections: [
    {
      title: "Quan hệ giữa hai đại lượng",
      paragraphs: ["Hàm số mô tả quan hệ giữa hai đại lượng."],
      source_section_indices: [1],
    },
  ],
  summary: {
    key_takeaways: ["Mỗi giá trị đầu vào trong tập xác định tương ứng một giá trị đầu ra."],
    key_concepts: ["Tập xác định", "Giá trị đầu ra"],
    important_formulas: [],
    source_section_indices: [1],
  },
  ai_supplement: {
    explanation: "Có thể hình dung hàm số như một chiếc máy nhận đầu vào và cho đầu ra.",
    examples: ["Máy tính nhân số nhập vào với hai là một ví dụ đơn giản."],
    extensions: [],
  },
};

async function testValidSchemaAndExactProvenance(): Promise<void> {
  let promptPayload = "";
  const analysis = await analyzePdfIntoLesson(
    { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
    extraction,
    async (options) => {
      const promptPart = options.contents[0].parts[0];
      promptPayload = "text" in promptPart ? promptPart.text : "";
      assert.equal(options.responseSchema !== undefined, true);
      return JSON.stringify(validResponse);
    }
  );
  assert.equal(analysis.title, validResponse.title);
  assert.deepEqual(analysis.theory_sections[0].source_section_indices, [1]);
  assert.match(promptPayload, /"pages":\[4\]/);
}

async function testInvalidSchemaAndUnverifiableCitationsFail(): Promise<void> {
  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      extraction,
      async () => JSON.stringify({ ...validResponse, theory_sections: [] })
    ),
    (error: unknown) => error instanceof PdfLessonAnalysisFailure && !error.retryable
  );

  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      extraction,
      async () =>
        JSON.stringify({
          ...validResponse,
          summary: { ...validResponse.summary, source_section_indices: [99] },
        })
    ),
    /unknown PDF sections/
  );
}

async function testNoApiKeyAndTimeoutAreClassified(): Promise<void> {
  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      extraction,
      async () => {
        throw new Error("GEMINI_API_KEY chưa được cấu hình");
      }
    ),
    (error: unknown) =>
      error instanceof PdfLessonAnalysisFailure &&
      !error.retryable &&
      error.message.includes("GEMINI_API_KEY")
  );
  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      extraction,
      async () => {
        throw new Error("AI_TIMEOUT: request timed out");
      }
    ),
    (error: unknown) => error instanceof PdfLessonAnalysisFailure && error.retryable
  );
  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      extraction,
      async () => {
        throw new Error("Dịch vụ AI phản hồi chậm quá giới hạn.");
      }
    ),
    (error: unknown) => error instanceof PdfLessonAnalysisFailure && error.retryable
  );
}

async function testUnusableExtractionDoesNotCallGemini(): Promise<void> {
  let called = false;
  await assert.rejects(
    analyzePdfIntoLesson(
      { id: "doc-id", title: "PDF Toán", subject: "Toán học", grade: 10 },
      { ...extraction, quality_passed: false },
      async () => {
        called = true;
        return JSON.stringify(validResponse);
      }
    ),
    /quality gate/
  );
  assert.equal(called, false);
}

async function main(): Promise<void> {
  await testValidSchemaAndExactProvenance();
  await testInvalidSchemaAndUnverifiableCitationsFail();
  await testNoApiKeyAndTimeoutAreClassified();
  await testUnusableExtractionDoesNotCallGemini();
  console.log("PDF lesson analysis tests passed.");
}

main().catch((error) => {
  console.error("PDF lesson analysis tests failed.", error);
  process.exitCode = 1;
});
