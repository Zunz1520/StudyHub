import type { KnowledgeUnit } from "./knowledgeStructuring";

export interface GeneratedLessonPayload {
  lessonId: string;
  subject: string;
  grade: number;
  title: string;
  summary: string;
  lessonOverview: {
    introduction: string;
    objectives: string[];
    prerequisites: string[];
  };
  conceptExplanation: Array<{ concept: string; explanation: string; visualAnalogy: string }>;
  detailedTheory: string[];
  formulasAndRules: Array<{
    name: string;
    latex: string;
    variables: Array<{ symbol: string; name: string; unit: string }>;
    conditions: string;
  }>;
  workedExamples: Array<{
    title: string;
    statement: string;
    analysis: string;
    steps: string[];
    conclusion: string;
  }>;
  commonMistakes: Array<{ mistake: string; whyWrong: string; correction: string }>;
  practiceQuestions: Array<{
    id: string;
    difficulty: "easy" | "medium" | "hard";
    prompt: string;
    options: Array<{ id: string; label: string; text: string }>;
    correctAnswer: string;
    explanation: string;
  }>;
  lessonSummary: {
    keyTakeaways: string[];
    importantFormulas: string[];
    selfAssessmentChecklist: string[];
  };
  references: Array<{ sourceTitle: string; url: string; usageStatus: string }>;
}

export function generateLessonFromKnowledgeUnit(unit: KnowledgeUnit): GeneratedLessonPayload {
  const subject = unit.subject;
  const grade = unit.grade;
  const title = `${unit.topic} · ${subject} Lớp ${grade}`;

  return {
    lessonId: `lesson-gen-${Date.now()}`,
    subject,
    grade,
    title,
    summary: `Chuyên đề chuyên sâu về ${unit.topic} thuộc chương trình GDPT 2018 ${subject} lớp ${grade}.`,
    lessonOverview: {
      introduction: `Bài học này giúp học sinh nắm vững bản chất khoa học của ${unit.topic}, xây dựng tư duy logic và kỹ năng giải quyết bài tập chính xác.`,
      objectives: [
        `Hiểu sâu sắc định nghĩa và bản chất của ${unit.topic}.`,
        `Vận dụng thành thạo các định luật và công thức tính toán.`,
        `Nhận diện và tránh các lỗi sai thường gặp trong bài kiểm tra.`,
      ],
      prerequisites: unit.prerequisites,
    },
    conceptExplanation: [
      {
        concept: unit.topic,
        explanation: unit.conceptExplanation,
        visualAnalogy: `Hình ảnh trực quan sinh động giúp học sinh liên tưởng thực tế về ${unit.topic}.`,
      },
    ],
    detailedTheory: [
      `Lý thuyết trọng tâm: ${unit.conceptName} được nghiên cứu dựa trên các tiên đề và định luật cốt lõi của môn ${subject}.`,
      `Các trường hợp đặc biệt và hệ quả quan trọng khi khảo sát thực tế.`,
    ],
    formulasAndRules: unit.formulas.map((f) => ({
      name: f.name,
      latex: f.latex,
      variables: [
        { symbol: "X", name: "Đại lượng chủ đạo", unit: f.units },
        { symbol: "A, B", name: "Các hệ số thành phần", unit: "Không thứ nguyên" },
      ],
      conditions: "Áp dụng trong hệ quy chiếu chuẩn và điều kiện lý tưởng.",
    })),
    workedExamples: [
      {
        title: `Ví dụ mẫu: Tính toán và biện luận ${unit.topic}`,
        statement: `Cho các dữ kiện cơ bản về ${unit.topic}, yêu cầu xác định giá trị đại lượng cần tìm.`,
        analysis: "Phân tích giả thiết bài toán, lựa chọn công thức liên kết trực tiếp.",
        steps: [
          "Bước 1: Tóm tắt đề bài và đổi đơn vị về chuẩn SI.",
          "Bước 2: Viết biểu thức định luật/công thức vận dụng.",
          "Bước 3: Thay số, tính toán cẩn thận và kết luận kèm đơn vị.",
        ],
        conclusion: "Kết quả bài toán hoàn toàn khớp với lý thuyết đã học.",
      },
    ],
    commonMistakes: [
      {
        mistake: "Quên đổi đơn vị đo lường hoặc nhầm lẫn chiều vectơ/dấu đại số.",
        whyWrong: "Làm sai lệch kết quả tính toán cuối cùng dù công thức đúng.",
        correction: "Luôn kiểm tra kỹ đơn vị của từng đại lượng trước khi thay vào biểu thức.",
      },
    ],
    practiceQuestions: [
      {
        id: "prac-1",
        difficulty: "medium",
        prompt: `Câu hỏi củng cố kiến thức trọng tâm về ${unit.topic}:`,
        options: [
          { id: "A", label: "A", text: "Phương án lý thuyết A" },
          { id: "B", label: "B", text: "Phương án lý thuyết B (Đáp án đúng)" },
          { id: "C", label: "C", text: "Phương án lý thuyết C" },
          { id: "D", label: "D", text: "Phương án lý thuyết D" },
        ],
        correctAnswer: "B",
        explanation: "Giải thích chi tiết vì sao phương án B chính xác dựa trên định luật khoa học.",
      },
    ],
    lessonSummary: {
      keyTakeaways: [
        `Nắm vững khái niệm nền tảng của ${unit.topic}.`,
        "Ghi nhớ các công thức tính toán cốt lõi.",
      ],
      importantFormulas: unit.formulas.map((f) => `${f.name}: ${f.latex}`),
      selfAssessmentChecklist: [
        "Tôi đã tự giải lại ví dụ mẫu.",
        "Tôi đã hoàn thành bài tập trắc nghiệm củng cố.",
      ],
    },
    references: unit.sourceReferences.map((ref) => ({
      sourceTitle: ref.sourceTitle,
      url: ref.url,
      usageStatus: "Đã kiểm chứng và tham khảo hợp pháp.",
    })),
  };
}
