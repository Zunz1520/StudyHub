import assert from "node:assert/strict";
import { routeHybridAiRequest } from "../hybridAiRouter";
import {
  filterAndRankRetrievalCandidates,
  performHybridRetrieval,
  type RetrievalCandidateChunk,
} from "../hybridRetrieval";
import { retrieveApprovedStudyChunks } from "../studyhubAi";
import { inferSubjectFromText } from "../../learning/subjectTaxonomy";
import {
  generateLocalFallbackAiResponse,
  retrieveCuratedKnowledgeMatches,
} from "../../../src/ai/ClientHybridAiFallback";
import { resolveStudentTutorContext } from "../studentContextResolver";

async function testLiveAndFallbackUseSameInferredSubject(): Promise<void> {
  const prompt = "Phân biệt quãng đường và độ dịch chuyển trong chuyển động";
  let liveSubject: string | undefined;
  let liveGrade: number | undefined;
  let liveKnowledgeContext = "";

  const live = await routeHybridAiRequest(
    { prompt, grade: 10 },
    {
      callGeminiFn: async (input, _intent, knowledgeContext) => {
        liveSubject = input.subject;
        liveGrade = input.grade;
        liveKnowledgeContext = knowledgeContext;
        return { answer: "Giải thích về quãng đường và độ dịch chuyển." };
      },
    }
  );
  const fallback = generateLocalFallbackAiResponse({ prompt, grade: 10 });

  assert.equal(liveSubject, "Vật lý");
  assert.equal(liveGrade, 10);
  assert.match(liveKnowledgeContext, /Vật lý Lớp 10/);
  assert.ok(live.citations.length > 0);
  assert.ok(live.citations.every((citation) => citation.curriculumTitle.includes("Vật lý")));
  assert.ok(fallback.citations.length > 0);
  assert.ok(fallback.citations.every((citation) => citation.curriculumTitle.includes("Vật lý")));

  let selectedGrade: number | undefined;
  await routeHybridAiRequest(
    { prompt, subject: "Vật lý", grade: 11 },
    {
      callGeminiFn: async (input) => {
        selectedGrade = input.grade;
        return { answer: "Giải thích ở lớp đã chọn." };
      },
    }
  );
  assert.equal(selectedGrade, 11);
}

async function testUnselectedGradeStaysUnknown(): Promise<void> {
  let liveGrade: number | undefined;
  const live = await routeHybridAiRequest(
    { prompt: "Phân biệt quãng đường và độ dịch chuyển" },
    {
      callGeminiFn: async (input) => {
        liveGrade = input.grade;
        return { answer: "Khái niệm được giải thích theo thông tin hiện có." };
      },
    }
  );
  assert.equal(liveGrade, undefined);
  assert.equal(live.evidenceStatus, "no_sources");
  assert.doesNotMatch(live.answer, /Lớp 10/);

  const fallback = generateLocalFallbackAiResponse({
    prompt: "Phân biệt quãng đường và độ dịch chuyển",
  });
  assert.equal(fallback.citations.length, 0);
  assert.doesNotMatch(fallback.answer, /Lớp 10/);
  const ambiguousFallback = generateLocalFallbackAiResponse({
    prompt: "Giải thích hiện tượng này",
  });
  assert.equal(ambiguousFallback.citations.length, 0);
  assert.doesNotMatch(ambiguousFallback.answer, /Toán học|Lớp 10/);

  const noGradeContext = await resolveStudentTutorContext(null, "", {
    subject: "Vật lý",
    queryText: "Quãng đường và độ dịch chuyển",
  });
  assert.equal(noGradeContext.grade, null);
  const gradeTenContext = await resolveStudentTutorContext(null, "", { grade: 10 });
  const gradeElevenContext = await resolveStudentTutorContext(null, "", { grade: 11 });
  assert.equal(gradeTenContext.grade, 10);
  assert.equal(gradeElevenContext.grade, 11);

  const noGradeRag = await retrieveApprovedStudyChunks(
    {} as never,
    { queryText: "quãng đường và độ dịch chuyển", context: { subject: "Vật lý" } }
  );
  assert.deepEqual(noGradeRag, []);
  const noGradeHybridRag = await performHybridRetrieval(
    {} as never,
    { queryText: "quãng đường và độ dịch chuyển", context: { subject: "Vật lý" } }
  );
  assert.deepEqual(noGradeHybridRag, []);
}

function testExplicitSubjectAndGradeAreStrictRetrievalFilters(): void {
  const candidates: RetrievalCandidateChunk[] = [
    {
      chunkId: "physics-10",
      documentId: "doc-physics-10",
      content: "Độ dịch chuyển và quãng đường trong chuyển động.",
      title: "Vật lý 10",
      subject: "Vật lý",
      grade: 10,
      lessonId: "physics-10",
      approvalStatus: "approved",
    },
    {
      chunkId: "physics-11",
      documentId: "doc-physics-11",
      content: "Độ dịch chuyển và quãng đường trong chuyển động.",
      title: "Vật lý 11",
      subject: "Vật lý",
      grade: 11,
      lessonId: "physics-11",
      approvalStatus: "approved",
    },
    {
      chunkId: "math-10",
      documentId: "doc-math-10",
      content: "Độ dịch chuyển và quãng đường trong chuyển động.",
      title: "Toán học 10",
      subject: "Toán học",
      grade: 10,
      approvalStatus: "approved",
    },
  ];

  const filtered = filterAndRankRetrievalCandidates(
    candidates,
    { subject: "Vật lý", grade: 10 },
    5
  );
  assert.deepEqual(filtered.map((item) => item.chunkId), ["physics-10"]);
  assert.deepEqual(
    filterAndRankRetrievalCandidates(candidates, { subject: "Vật lý" }, 5),
    []
  );
  assert.deepEqual(
    filterAndRankRetrievalCandidates(
      candidates,
      { subject: "Vật lý", lessonId: "physics-10" },
      5
    ).map((item) => item.chunkId),
    ["physics-10"]
  );

  const explicitMismatch = generateLocalFallbackAiResponse({
    prompt: "Độ dịch chuyển và quãng đường",
    subject: "Hóa học",
    grade: 10,
  });
  assert.equal(explicitMismatch.citations.length, 0);
  assert.equal(explicitMismatch.evidenceStatus, "no_sources");
}

function testOtherSubjectsAreInferredWithoutMathDefault(): void {
  assert.equal(inferSubjectFromText("Phân tích nguyên nhân chiến tranh"), "Lịch sử");
  assert.equal(inferSubjectFromText("Toàn bộ quá trình quang hợp của tế bào"), "Sinh học");
  const historyFallback = generateLocalFallbackAiResponse({
    prompt: "Phân tích nguyên nhân chiến tranh",
    grade: 10,
  });
  assert.match(historyFallback.answer, /Lịch sử/);
  assert.equal(historyFallback.citations.length, 0);
  assert.match(historyFallback.answer, /kho nội bộ|kho học liệu|Lưu ý nguồn/i);

  const matches = retrieveCuratedKnowledgeMatches({
    prompt: "Phân biệt quãng đường và độ dịch chuyển",
    grade: 10,
  });
  assert.ok(matches.every(({ curr }) => curr?.subject === "Vật lý"));
}

async function testLiveAnswerDisclosesMissingStudyMaterial(): Promise<void> {
  const live = await routeHybridAiRequest(
    {
      prompt: "Phân tích nguyên nhân chiến tranh",
      subject: "Lịch sử",
      grade: 10,
    },
    {
      callGeminiFn: async () => ({ answer: "Có một số nguyên nhân lịch sử." }),
    }
  );

  assert.equal(live.evidenceStatus, "no_sources");
  assert.match(live.answer, /Kho học liệu đã xác minh.*chưa có tài liệu phù hợp/i);
}

async function run(): Promise<void> {
  await testLiveAndFallbackUseSameInferredSubject();
  testExplicitSubjectAndGradeAreStrictRetrievalFilters();
  testOtherSubjectsAreInferredWithoutMathDefault();
  await testLiveAnswerDisclosesMissingStudyMaterial();
  await testUnselectedGradeStaysUnknown();
  console.log("✅ Hybrid AI subject-context tests passed.");
}

run().catch((err) => {
  console.error("❌ Hybrid AI subject-context test failure:", err);
  process.exit(1);
});
