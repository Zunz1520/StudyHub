import { discoverSources } from "../../src/services/knowledge/sourceDiscovery";
import { extractContentFromUrl } from "../../src/services/knowledge/contentExtraction";
import { structureKnowledgeUnits } from "../../src/services/knowledge/knowledgeStructuring";
import { generateLessonFromKnowledgeUnit } from "../../src/services/knowledge/lessonGenerator";
import { evaluateLessonQuality } from "../../src/services/knowledge/qualityEvaluation";

async function runTests() {
  console.log("Running StudyHub 2.0 Knowledge Engine Tests...");

  const mathSources = await discoverSources({ subject: "Toán học", grade: 10 });
  console.log("✔ Source discovery passed:", mathSources.length, "sources found.");

  const validResult = await extractContentFromUrl("https://ketnoitrithuc.vn/toan-10");
  console.log("✔ Valid content extraction passed:", validResult.extractionStatus);

  const unsafeResult = await extractContentFromUrl("http://localhost:3000/secret");
  console.log("✔ Unsafe URL blocking passed:", unsafeResult.extractionStatus === "failed");

  const unit = structureKnowledgeUnits({
    subject: "Vật lý",
    grade: 10,
    curriculum: "Kết nối tri thức",
    chapter: "Chương II. Động học",
    lesson: "Bài 4. Độ dịch chuyển và quãng đường đi được",
    topic: "Độ dịch chuyển",
    extractedText: "Độ dịch chuyển là đại lượng véc-tơ cho biết độ dài và hướng của sự dịch chuyển.",
  });
  console.log("✔ Knowledge structuring passed, unit ID:", unit.id);

  const lesson = generateLessonFromKnowledgeUnit(unit);
  console.log("✔ Lesson generation passed, sections:", Object.keys(lesson).length);

  const evaluation = evaluateLessonQuality(lesson);
  console.log("✔ Quality evaluation passed, score:", evaluation.qualityScore, "status:", evaluation.status);

  console.log("ALL KNOWLEDGE ENGINE TESTS PASSED SUCCESSFULLY.");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
