import assert from "node:assert/strict";
import {
  CANONICAL_SUBJECTS,
  canonicalizeSubject,
  getSubjectPedagogyGuidance,
  isSameCanonicalSubject,
} from "../../learning/subjectTaxonomy";
import { computeSubjectReadinessStatus } from "../../admin/readinessService";
import { isPrivateOrReservedIp, verifyExternalUrl } from "../../resources/urlVerifier";
import {
  analyzeAndValidateExtractedContent,
  buildMetadataAwareChunks,
  cleanExtractedText,
  detectNormalizedSections,
} from "../../documents/contentPipeline";
import { LearningHttpError, validateSectionsPayload } from "../../learning/contentValidator";
import {
  extractPlainTextFromLessonSection,
  filterAndRankRetrievalCandidates,
  type RetrievalCandidateChunk,
} from "../hybridRetrieval";

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

async function main() {
  // -------------------------------------------------------------------------
  // 1. Multi-Subject Taxonomy & Readiness Matrix
  // -------------------------------------------------------------------------
  await runTest("Taxonomy covers exact 6 canonical subjects and normalizes aliases", () => {
    assert.deepEqual([...CANONICAL_SUBJECTS], [
      "Toán học",
      "Vật lý",
      "Hóa học",
      "Sinh học",
      "Tin học",
      "Tiếng Anh",
    ]);
    assert.equal(canonicalizeSubject("Toán"), "Toán học");
    assert.equal(canonicalizeSubject("Vật lí"), "Vật lý");
    assert.equal(canonicalizeSubject("Hóa"), "Hóa học");
    assert.equal(canonicalizeSubject("Sinh"), "Sinh học");
    assert.equal(canonicalizeSubject("Tin"), "Tin học");
    assert.equal(canonicalizeSubject("English"), "Tiếng Anh");

    assert.equal(isSameCanonicalSubject("Vật lí", "Vật lý"), true);
    assert.equal(isSameCanonicalSubject("Toán học", "Vật lý"), false);

    for (const subj of CANONICAL_SUBJECTS) {
      const guidance = getSubjectPedagogyGuidance(subj);
      assert.ok(guidance.length > 30, `Missing pedagogy guidance for ${subj}`);
    }
  });

  await runTest("Readiness matrix distinguishes EMPTY, METADATA_ONLY, REVIEW_REQUIRED, CONTENT_READY, PUBLISHED", () => {
    assert.equal(
      computeSubjectReadinessStatus({
        curriculaCount: 0,
        chaptersCount: 0,
        lessonsCount: 0,
        publishedLessonsCount: 0,
        lessonsWithRealContentCount: 0,
        actualContentChars: 0,
        questionsCount: 0,
        authorizedDocsCount: 0,
        extractedDocsCount: 0,
        approvedDocsCount: 0,
        indexedDocsCount: 0,
      }),
      "EMPTY"
    );

    // Published lesson flag WITHOUT real section body must stay METADATA_ONLY
    assert.equal(
      computeSubjectReadinessStatus({
        curriculaCount: 1,
        chaptersCount: 2,
        lessonsCount: 5,
        publishedLessonsCount: 2,
        lessonsWithRealContentCount: 0,
        actualContentChars: 0,
        questionsCount: 0,
        authorizedDocsCount: 0,
        extractedDocsCount: 0,
        approvedDocsCount: 0,
        indexedDocsCount: 0,
      }),
      "METADATA_ONLY"
    );

    assert.equal(
      computeSubjectReadinessStatus({
        curriculaCount: 1,
        chaptersCount: 2,
        lessonsCount: 5,
        publishedLessonsCount: 0,
        lessonsWithRealContentCount: 1,
        actualContentChars: 350,
        questionsCount: 0,
        authorizedDocsCount: 0,
        extractedDocsCount: 0,
        approvedDocsCount: 0,
        indexedDocsCount: 0,
      }),
      "REVIEW_REQUIRED"
    );

    assert.equal(
      computeSubjectReadinessStatus({
        curriculaCount: 1,
        chaptersCount: 2,
        lessonsCount: 5,
        publishedLessonsCount: 0,
        lessonsWithRealContentCount: 0,
        actualContentChars: 0,
        questionsCount: 0,
        authorizedDocsCount: 1,
        extractedDocsCount: 1,
        approvedDocsCount: 1,
        indexedDocsCount: 0,
      }),
      "CONTENT_READY"
    );

    assert.equal(
      computeSubjectReadinessStatus({
        curriculaCount: 1,
        chaptersCount: 2,
        lessonsCount: 5,
        publishedLessonsCount: 1,
        lessonsWithRealContentCount: 1,
        actualContentChars: 420,
        questionsCount: 2,
        authorizedDocsCount: 1,
        extractedDocsCount: 1,
        approvedDocsCount: 1,
        indexedDocsCount: 1,
      }),
      "PUBLISHED"
    );
  });

  // -------------------------------------------------------------------------
  // 2. SSRF-Safe External URL Verifier
  // -------------------------------------------------------------------------
  await runTest("SSRF protection blocks private/loopback/metadata IPs and unsafe protocols", async () => {
    assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("10.12.0.5"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("192.168.1.10"), true);
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

    const localRes = await verifyExternalUrl("http://127.0.0.1:3000/secret");
    assert.equal(localRes.status, "LINK_NOT_VERIFIED");
    assert.equal(localRes.errorCode, "SSRF_BLOCKED_HOST");

    const dnsPrivateRes = await verifyExternalUrl("https://evil.example.com/bai-1.html", {
      dnsLookup: async () => ["10.0.0.25"],
    });
    assert.equal(dnsPrivateRes.status, "LINK_NOT_VERIFIED");
    assert.equal(dnsPrivateRes.errorCode, "SSRF_BLOCKED_DNS_IP");

    const redirectPrivateRes = await verifyExternalUrl("https://public.example.com/bai-1.html", {
      dnsLookup: async () => ["93.184.216.34"],
      fetcher: async () => ({
        status: 302,
        headers: { get: (k) => (k.toLowerCase() === "location" ? "http://169.254.169.254/latest/meta-data" : null) },
        text: async () => "",
      }),
    });
    assert.equal(redirectPrivateRes.status, "LINK_NOT_VERIFIED");
    assert.equal(redirectPrivateRes.errorCode, "SSRF_BLOCKED_HOST");
  });

  await runTest("URL verifier rejects homepages, search pages, generic index hubs, 404s, and subject mismatches", async () => {
    const publicDns = async () => ["93.184.216.34"];

    const homeRes = await verifyExternalUrl("https://loigiaihay.com/", {
      subject: "Toán học",
      dnsLookup: publicDns,
    });
    assert.equal(homeRes.status, "LINK_NOT_VERIFIED");
    assert.equal(homeRes.errorCode, "HOMEPAGE_NOT_ALLOWED");

    const searchRes = await verifyExternalUrl("https://loigiaihay.com/tim-kiem?q=menh+de", {
      subject: "Toán học",
      dnsLookup: publicDns,
    });
    assert.equal(searchRes.status, "LINK_NOT_VERIFIED");
    assert.equal(searchRes.errorCode, "SEARCH_PAGE_NOT_ALLOWED");

    const hubRes = await verifyExternalUrl(
      "https://vietjack.com/giai-bai-tap-vat-li-10-ket-noi-tri-thuc/index.jsp",
      { subject: "Vật lý", lessonTitle: "Bài 4. Độ dịch chuyển", dnsLookup: publicDns }
    );
    assert.equal(hubRes.status, "LINK_NOT_VERIFIED");
    assert.equal(hubRes.errorCode, "GENERIC_CATEGORY_HUB_URL");

    const notFoundRes = await verifyExternalUrl("https://loigiaihay.com/bai-1-menh-de-a105396.html", {
      subject: "Toán học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 404,
        headers: { get: () => "text/html; charset=utf-8" },
        text: async () => "<title>404 Not Found</title>",
      }),
    });
    assert.equal(notFoundRes.status, "LINK_NOT_VERIFIED");
    assert.equal(notFoundRes.errorCode, "HTTP_404");

    const mismatchRes = await verifyExternalUrl("https://loigiaihay.com/bai-1-a123.html", {
      subject: "Hóa học",
      lessonTitle: "Nguyên tố hóa học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html; charset=utf-8" },
        text: async () =>
          "<html><head><title>Toán học 10 Bài 1: Mệnh đề</title></head><body>...</body></html>",
      }),
    });
    assert.equal(mismatchRes.status, "LINK_NOT_VERIFIED");
    assert.equal(mismatchRes.errorCode, "SUBJECT_MISMATCH");

    const validRes = await verifyExternalUrl("https://loigiaihay.com/bai-1-menh-de-toan-10-a105396.html", {
      subject: "Toán học",
      grade: 10,
      lessonTitle: "Bài 1. Mệnh đề và Tập hợp",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html; charset=utf-8" },
        text: async () =>
          `<html><head>
            <title>Giải Toán 10 Bài 1: Mệnh đề - Kết nối tri thức</title>
            <link rel="canonical" href="https://loigiaihay.com/bai-1-menh-de-toan-10-a105396.html" />
            <meta name="description" content="Hướng dẫn giải bài tập Mệnh đề Toán 10." />
          </head><body></body></html>`,
      }),
    });
    assert.equal(validRes.status, "LINK_VERIFIED");
    assert.equal(validRes.contentMode, "EXTERNAL_REFERENCE");
    assert.equal(validRes.httpStatus, 200);
    assert.equal(validRes.pageTitle, "Giải Toán 10 Bài 1: Mệnh đề - Kết nối tri thức");
  });

  // -------------------------------------------------------------------------
  // 3. Content Ingestion Normalization & Quality Validation Pipeline
  // -------------------------------------------------------------------------
  await runTest("Content pipeline rejects title-only metadata, garbled text, and EXTERNAL_REFERENCE", () => {
    const shortReport = analyzeAndValidateExtractedContent({
      title: "Bài 1. Mệnh đề",
      subject: "Toán học",
      grade: 10,
      rightsBasis: "explicit_license",
      rawText: "Bài 1. Mệnh đề - Toán 10 Kết nối tri thức.",
    });
    assert.equal(shortReport.qualityPassed, false);
    assert.equal(shortReport.isMetadataOnly, true);
    assert.ok(shortReport.issues.some((i) => i.code === "METADATA_ONLY_INSUFFICIENT_CONTENT"));

    const garbledReport = analyzeAndValidateExtractedContent({
      title: "Tài liệu Hóa 10",
      subject: "Hóa học",
      grade: 10,
      rightsBasis: "explicit_license",
      rawText: `${"Nội dung hóa học \uFFFD\uFFFD\uFFFD ".repeat(20)}`,
    });
    assert.equal(garbledReport.qualityPassed, false);
    assert.ok(garbledReport.issues.some((i) => i.code === "GARBLED_ENCODING"));

    const extReport = analyzeAndValidateExtractedContent({
      title: "Link ngoài",
      subject: "Sinh học",
      grade: 10,
      contentMode: "EXTERNAL_REFERENCE",
      rightsBasis: "explicit_license",
      rawText: "Nội dung dài hơn 200 ký tự để kiểm tra rằng EXTERNAL_REFERENCE luôn bị chặn khỏi RAG. ".repeat(5),
    });
    assert.equal(extReport.qualityPassed, false);
    assert.ok(extReport.issues.some((i) => i.code === "EXTERNAL_REFERENCE_NOT_INDEXABLE"));
  });

  await runTest("Content pipeline cleans text, detects headings/tables/formulas, and passes quality gate", () => {
    const raw =
      "# 1. Khái niệm Mệnh đề\r\n" +
      "Trong Toán học, mệnh đề là một khẳng định có tính đúng hoặc sai rõ ràng. Một mệnh đề không thể vừa đúng vừa sai trong cùng một hệ quy chiếu.\r\n\r\n" +
      "# 2. Bảng chân trị phủ định\r\n" +
      "| P | Không P |\r\n" +
      "| Đúng | Sai |\r\n" +
      "| Sai | Đúng |\r\n\r\n" +
      "$$\\overline{P} \\text{ là mệnh đề phủ định của } P$$";

    const cleaned = cleanExtractedText(raw);
    assert.ok(!cleaned.includes("\r"));

    const sections = detectNormalizedSections(cleaned);
    assert.ok(sections.some((s) => s.kind === "heading"));
    assert.ok(sections.some((s) => s.kind === "table"));
    assert.ok(sections.some((s) => s.kind === "formula"));

    const report = analyzeAndValidateExtractedContent({
      title: "Mệnh đề Toán 10",
      subject: "Toán",
      grade: 10,
      rightsBasis: "explicit_license",
      contentMode: "AUTHORIZED_CONTENT",
      rawText: raw,
    });
    assert.equal(report.qualityPassed, true);
    assert.equal(report.isMetadataOnly, false);
    assert.ok(report.metrics.headingCount >= 2);
    assert.equal(report.metrics.tableCount, 1);
    assert.equal(report.metrics.formulaCount, 1);
  });

  // -------------------------------------------------------------------------
  // 4. Structured Lesson Block Validation (HEADING, TABLE, QUESTION + XSS guard)
  // -------------------------------------------------------------------------
  await runTest("Structured lesson validator accepts HEADING, TABLE, QUESTION and blocks XSS", () => {
    const valid = validateSectionsPayload([
      {
        sectionKey: "sec-head",
        title: "Mục I. Khái niệm nguyên tử",
        sectionType: "HEADING",
        sortOrder: 1,
        contentJson: { level: 2, text: "Mục I. Khái niệm nguyên tử", subtitle: "Hóa học 10" },
        estimatedSeconds: 30,
      },
      {
        sectionKey: "sec-table",
        title: "Bảng hạt cơ bản",
        sectionType: "TABLE",
        sortOrder: 2,
        contentJson: {
          caption: "Các loại hạt cấu tạo nguyên tử",
          headers: ["Loại hạt", "Ký hiệu", "Điện tích tương đối"],
          rows: [
            ["Proton", "p", "+1"],
            ["Neutron", "n", "0"],
            ["Electron", "e", "-1"],
          ],
        },
        estimatedSeconds: 120,
      },
      {
        sectionKey: "sec-question",
        title: "Câu hỏi kiểm tra nhanh",
        sectionType: "QUESTION",
        sortOrder: 3,
        contentJson: {
          questionType: "single_choice",
          prompt: "Hạt nào mang điện tích âm trong nguyên tử?",
          options: [
            { id: "A", label: "A", text: "Proton" },
            { id: "B", label: "B", text: "Neutron" },
            { id: "C", label: "C", text: "Electron" },
            { id: "D", label: "D", text: "Hạt nhân" },
          ],
          correctAnswer: "C",
          explanation: "Electron chuyển động ở lớp vỏ nguyên tử và mang điện tích -1.",
        },
        estimatedSeconds: 90,
      },
    ]);

    assert.equal(valid.length, 3);
    assert.equal(valid[0].sectionType, "HEADING");
    assert.equal(valid[1].sectionType, "TABLE");
    assert.equal(valid[2].sectionType, "QUESTION");

    assert.throws(
      () =>
        validateSectionsPayload([
          {
            sectionKey: "sec-xss",
            title: "XSS test",
            sectionType: "TABLE",
            sortOrder: 1,
            contentJson: {
              headers: ["Col"],
              rows: [["<script>alert(1)</script>"]],
            },
          },
        ]),
      (err) => err instanceof LearningHttpError && err.code === "UNSAFE_CONTENT_REJECTED"
    );
  });

  // -------------------------------------------------------------------------
  // 5. Metadata-Aware Chunking & Hybrid RAG Subject Isolation
  // -------------------------------------------------------------------------
  await runTest("Metadata-aware chunking tags every chunk with canonical subject and hierarchy IDs", () => {
    const sampleBody =
      "# Định luật bảo toàn khối lượng\n" +
      "Trong một phản ứng hóa học, tổng khối lượng của các chất sản phẩm bằng tổng khối lượng của các chất tham gia phản ứng.\n\n" +
      "# Ví dụ cân bằng phương trình\n" +
      "2H2 + O2 -> 2H2O. Tổng khối lượng H2 và O2 ban đầu bằng khối lượng nước tạo thành sau phản ứng hoàn toàn.";

    const chunks = buildMetadataAwareChunks(sampleBody, {
      subject: "Hóa",
      grade: 8,
      curriculumId: "curr-hoa-8",
      chapterId: "chap-hoa-8-1",
      lessonId: "lesson-hoa-8-btkl",
      textbookSeries: "Kết nối tri thức với cuộc sống",
      sourceType: "studyhub_authored",
      approvalStatus: "approved",
      permissionStatus: "approved",
      contentMode: "AUTHORIZED_CONTENT",
    });

    assert.ok(chunks.length >= 1);
    assert.equal(chunks[0].metadata.subject, "Hóa học");
    assert.equal(chunks[0].metadata.grade, 8);
    assert.equal(chunks[0].metadata.curriculum_id, "curr-hoa-8");
    assert.equal(chunks[0].metadata.chapter_id, "chap-hoa-8-1");
    assert.equal(chunks[0].metadata.lesson_id, "lesson-hoa-8-btkl");
    assert.equal(chunks[0].metadata.content_mode, "AUTHORIZED_CONTENT");
  });

  await runTest("Hybrid RAG retrieval enforces strict canonical subject isolation, excludes EXTERNAL_REFERENCE, and ranks hierarchy", () => {
    const candidates: RetrievalCandidateChunk[] = [
      {
        chunkId: "c-math-other-lesson",
        documentId: "doc-math-1",
        content: "Mệnh đề toán học và bảng chân trị tổng quát.",
        title: "Toán 10 - Tổng quan",
        subject: "Toán học",
        grade: 10,
        curriculumId: "curr-toan-10",
        chapterId: "chap-1",
        lessonId: "lesson-other",
        contentMode: "AUTHORIZED_CONTENT",
        approvalStatus: "approved",
        similarity: 0.92,
        baseRank: 1,
      },
      {
        chunkId: "c-math-exact-lesson",
        documentId: "doc-math-2",
        content: "Tập hợp con và các phép toán giao, hợp, hiệu trên hai tập hợp.",
        title: "Toán 10 - Bài 2 Tập hợp",
        subject: "Toán",
        grade: 10,
        curriculumId: "curr-toan-10",
        chapterId: "chap-1",
        lessonId: "lesson-toan-2",
        contentMode: "AUTHORIZED_CONTENT",
        approvalStatus: "approved",
        similarity: 0.8,
        baseRank: 3,
      },
      {
        chunkId: "c-physics-leak",
        documentId: "doc-phys-1",
        content: "Độ dịch chuyển và vận tốc tức thời trong Vật lý 10.",
        title: "Vật lý 10",
        subject: "Vật lý",
        grade: 10,
        contentMode: "AUTHORIZED_CONTENT",
        approvalStatus: "approved",
        similarity: 0.99,
        baseRank: 1,
      },
      {
        chunkId: "c-external-ref",
        documentId: "doc-ext-1",
        content: "Loigiaihay.com URL tham khảo bên ngoài.",
        title: "External Link",
        subject: "Toán học",
        grade: 10,
        contentMode: "EXTERNAL_REFERENCE",
        approvalStatus: "approved",
        similarity: 0.99,
      },
      {
        chunkId: "c-revoked",
        documentId: "doc-revoked-1",
        content: "Tài liệu đã bị thu hồi quyền.",
        title: "Revoked Doc",
        subject: "Toán học",
        grade: 10,
        contentMode: "AUTHORIZED_CONTENT",
        approvalStatus: "revoked",
        similarity: 0.99,
      },
    ];

    const ranked = filterAndRankRetrievalCandidates(
      candidates,
      {
        subject: "Toán học",
        grade: 10,
        curriculumId: "curr-toan-10",
        chapterId: "chap-1",
        lessonId: "lesson-toan-2",
      },
      5
    );

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].chunkId, "c-math-exact-lesson");
    assert.ok(ranked.every((c) => c.subject === "Toán học"));

    const emptyResult = filterAndRankRetrievalCandidates(candidates, { subject: "Tiếng Anh" }, 5);
    assert.equal(emptyResult.length, 0);

    const extracted = extractPlainTextFromLessonSection({
      title: "Bảng so sánh",
      section_type: "TABLE",
      content_json: {
        headers: ["Khái niệm", "Ký hiệu"],
        rows: [["Giao hai tập hợp", "A ∩ B"]],
      },
    });
    assert.ok(extracted.includes("Giao hai tập hợp"));
  });

  console.log(`\nMulti-Subject RAG & Ingestion Tests Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
