import type {
  CognitiveLevel,
  Curriculum,
  CurriculumSource,
  EducationLevel,
  KnowledgeConceptSummary,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeTreeItem,
  KnowledgeNodeType,
  KnowledgePrerequisiteLink,
  KnowledgeSkillSummary,
  StructuredLearningObjective,
  VerificationStatus,
} from "../../../types/diagnosis";

/**
 * ISOLATED DEVELOPMENT SAMPLE DATA
 * ---------------------------------------------------------------------------
 * Strictly isolated from production Supabase data. Used ONLY when the live
 * database is unavailable or unauthenticated in development/preview so the
 * Pilot Knowledge Tree (Vật lý 10 – Kết nối tri thức với cuộc sống) can be
 * explored interactively. Never generates or invents student assessment stats.
 */
export const DEV_SAMPLE_CURRICULUM_ID =
  "00000000-0000-4000-8000-000000001001";

export const DEV_SAMPLE_NOTICE =
  "Dữ liệu mẫu phát triển (Development Sample) · Tách biệt khỏi dữ liệu sản xuất";

const DEV_TIMESTAMP = "2026-01-15T00:00:00.000Z";

export const DEV_SAMPLE_CURRICULUM: Curriculum = {
  id: DEV_SAMPLE_CURRICULUM_ID,
  code: "GDPT2018-THPT-L10-VATLY-KNTT",
  title: "Vật lý 10 - Kết nối tri thức với cuộc sống",
  education_level: "high_school",
  grade: 10,
  subject: "Vật lý",
  curriculum_framework: "Chương trình GDPT 2018",
  textbook_series: "Kết nối tri thức với cuộc sống",
  academic_year: "2024-2025",
  description:
    "Chương trình Vật lý lớp 10 theo GDPT 2018 (7 chương, 34 bài học). Trạng thái hiện tại: Cần rà soát đối chiếu bản in/PDF chính thức của NXB Giáo dục Việt Nam.",
  version: 1,
  verification_status: "needs_review",
  source_reference:
    "Chương trình GDPT 2018 môn Vật lí (Bộ GD&ĐT) & Mục lục SGK Vật lí 10 - Kết nối tri thức với cuộc sống",
  is_active: true,
  created_at: DEV_TIMESTAMP,
  updated_at: DEV_TIMESTAMP,
};

const DEV_SAMPLE_SOURCE: CurriculumSource = {
  id: "00000000-0000-4000-8000-000000009001",
  curriculum_id: DEV_SAMPLE_CURRICULUM_ID,
  title:
    "Sách giáo khoa Vật lí 10 - Kết nối tri thức với cuộc sống (Mục lục chuẩn GDPT 2018)",
  source_type: "textbook",
  publisher: "Nhà xuất bản Giáo dục Việt Nam",
  publication_year: 2022,
  isbn_or_code: "SGK-VL10-KNTT-2018",
  url: null,
  notes:
    "Bản mẫu phát triển đối chiếu mục lục; cần rà soát bản PDF/sách in chính thức trước khi chuyển trạng thái đã xác minh.",
  verification_status: "needs_review",
  created_at: DEV_TIMESTAMP,
  updated_at: DEV_TIMESTAMP,
};

interface SampleNodeSpec {
  id: string;
  parent_id: string | null;
  code: string;
  title: string;
  slug: string;
  node_type: KnowledgeNodeType;
  depth: number;
  sort_order: number;
  description: string;
  difficulty_level: number;
  cognitive_levels: CognitiveLevel[];
  learning_objectives: string[];
  structured_objectives?: StructuredLearningObjective[];
  concepts?: KnowledgeConceptSummary[];
  skills?: KnowledgeSkillSummary[];
  prerequisite_codes?: string[];
}

const SAMPLE_SPECS: SampleNodeSpec[] = [
  // Chương I: Mở đầu
  {
    id: "dev-ch1",
    parent_id: null,
    code: "VL10-CH1",
    title: "Chương I. Mở đầu",
    slug: "chuong-1-mo-dau",
    node_type: "chapter",
    depth: 0,
    sort_order: 1,
    description:
      "Giới thiệu đối tượng, phương pháp học tập Vật lí, quy tắc an toàn phòng thực hành và cách xác định sai số phép đo.",
    difficulty_level: 1,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: [
      "Nêu được đối tượng nghiên cứu của Vật lí học và các lĩnh vực chính.",
      "Thực hiện đúng quy tắc an toàn phòng thực hành và tính sai số phép đo.",
    ],
  },
  {
    id: "dev-b01",
    parent_id: "dev-ch1",
    code: "VL10-B01",
    title: "Bài 1. Làm quen với Vật lí",
    slug: "bai-1-lam-quen-voi-vat-li",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description:
      "Đối tượng nghiên cứu của Vật lí, phương pháp thực nghiệm, phương pháp mô hình và ảnh hưởng của Vật lí đến đời sống.",
    difficulty_level: 1,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: [
      "Nêu được đối tượng nghiên cứu và vai trò của Vật lí trong khoa học, kỹ thuật.",
      "Phân biệt được phương pháp thực nghiệm và phương pháp mô hình.",
    ],
  },
  {
    id: "dev-b02",
    parent_id: "dev-ch1",
    code: "VL10-B02",
    title: "Bài 2. Các quy tắc an toàn trong phòng thực hành Vật lí",
    slug: "bai-2-quy-tac-an-toan-phong-thuc-hanh",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description:
      "Nhận diện biển cảnh báo an toàn điện, nhiệt, hóa chất, thiết bị phóng xạ và quy trình xử lý sự cố phòng thí nghiệm.",
    difficulty_level: 1,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: [
      "Nhận biết được ý nghĩa các biển cảnh báo an toàn trong phòng thực hành.",
      "Nêu được các quy tắc an toàn khi sử dụng thiết bị điện và thí nghiệm cơ - nhiệt - quang.",
    ],
  },
  {
    id: "dev-b03",
    parent_id: "dev-ch1",
    code: "VL10-B03",
    title: "Bài 3. Thực hành tính sai số trong phép đo. Ghi kết quả đo",
    slug: "bai-3-thuc-hanh-tinh-sai-so",
    node_type: "lesson",
    depth: 1,
    sort_order: 3,
    description:
      "Phân biệt phép đo trực tiếp và gián tiếp; xác định sai số ngẫu nhiên, sai số dụng cụ, sai số tuyệt đối, sai số tỉ đối và quy tắc ghi kết quả đo.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Phân biệt được phép đo trực tiếp và phép đo gián tiếp.",
      "Tính được giá trị trung bình, sai số tuyệt đối, sai số tỉ đối và ghi đúng kết quả đo.",
    ],
  },
  {
    id: "dev-b03-t1",
    parent_id: "dev-b03",
    code: "VL10-B03-T1",
    title: "Sai số tuyệt đối, sai số tỉ đối và ghi kết quả đo",
    slug: "sai-so-tuyet-doi-va-sai-so-ti-doi",
    node_type: "topic",
    depth: 2,
    sort_order: 1,
    description:
      "Xử lý số liệu thực nghiệm qua n lần đo: tính giá trị trung bình, sai số ngẫu nhiên, cộng sai số dụng cụ và biểu diễn ΔA / Ā.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Tính được giá trị trung bình Ā và sai số tuyệt đối ΔA = ΔĀ + ΔA_dc.",
      "Biểu diễn đúng kết quả đo A = Ā ± ΔA theo quy tắc làm tròn.",
    ],
    structured_objectives: [
      {
        id: "obj-b03-t1-1",
        code: "OBJ-VL10-B03-01",
        action_verb: "Tính và biểu diễn",
        cognitive_level: "application",
        description:
          "Tính được sai số ngẫu nhiên trung bình, sai số tuyệt đối, sai số tỉ đối và viết kết quả phép đo đúng quy tắc.",
        assessment_criteria: [
          "Tính đúng Ā = (A₁ + ... + Aₙ)/n và ΔĀ.",
          "Áp dụng được quy tắc sai số phép đo gián tiếp cho tổng, hiệu, tích, thương.",
        ],
      },
    ],
    concepts: [
      {
        code: "CON-VL10-ERROR",
        name: "Sai số tuyệt đối và sai số tỉ đối",
        category: "experimental_method",
        summary:
          "Sai số tuyệt đối cho biết phạm vi sai lệch của giá trị đo; sai số tỉ đối đánh giá mức độ chính xác của phép đo.",
        formula_latex: "\\Delta A = \\overline{\\Delta A} + \\Delta A_{dc};\\quad \\delta A = \\frac{\\Delta A}{\\overline{A}}\\cdot 100\\%",
        units: "Theo đại lượng đo & %",
      },
    ],
    skills: [
      {
        code: "SK-EXP-ERROR",
        name: "Xử lý số liệu và đánh giá sai số thí nghiệm",
        category: "experimental_reasoning",
        description: "Đọc thang chia dụng cụ, tính giá trị trung bình và sai số phép đo.",
      },
    ],
  },

  // Chương II: Động học
  {
    id: "dev-ch2",
    parent_id: null,
    code: "VL10-CH2",
    title: "Chương II. Động học",
    slug: "chuong-2-dong-hoc",
    node_type: "chapter",
    depth: 0,
    sort_order: 2,
    description:
      "Mô tả chuyển động cơ học: độ dịch chuyển, vận tốc, gia tốc, đồ thị độ dịch chuyển - thời gian, đồ thị vận tốc - thời gian, rơi tự do và chuyển động ném.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application"],
    learning_objectives: [
      "Phân biệt được quãng đường và độ dịch chuyển, tốc độ và vận tốc.",
      "Vận dụng được hệ thức và đồ thị của chuyển động thẳng biến đổi đều, rơi tự do, chuyển động ném.",
    ],
  },
  {
    id: "dev-b04",
    parent_id: "dev-ch2",
    code: "VL10-B04",
    title: "Bài 4. Độ dịch chuyển và quãng đường đi được",
    slug: "bai-4-do-dich-chuyen-va-quang-duong",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description:
      "Khái niệm hệ tọa độ, vị trí vật, quãng đường đi được (vô hướng) và độ dịch chuyển (vectơ nối vị trí đầu - cuối).",
    difficulty_level: 2,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: [
      "Nêu được định nghĩa độ dịch chuyển và phân biệt với quãng đường đi được.",
    ],
  },
  {
    id: "dev-b04-t1",
    parent_id: "dev-b04",
    code: "VL10-B04-T1",
    title: "Phân biệt quãng đường s và độ dịch chuyển d",
    slug: "phan-biet-quang-duong-va-do-dich-chuyen",
    node_type: "topic",
    depth: 2,
    sort_order: 1,
    description:
      "So sánh đại lượng vô hướng (s ≥ 0) và vectơ độ dịch chuyển (d = x₂ - x₁ trên trục thẳng; |d| ≤ s).",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Xác định được độ lớn và hướng của độ dịch chuyển khi vật đổi chiều hoặc đi theo nhiều đoạn thẳng.",
    ],
    concepts: [
      {
        code: "CON-VL10-DISP",
        name: "Độ dịch chuyển",
        category: "physical_quantity",
        summary: "Đại lượng vectơ cho biết sự thay đổi vị trí từ điểm đầu đến điểm cuối.",
        formula_latex: "d = x_2 - x_1",
        units: "m",
      },
    ],
    skills: [
      {
        code: "SK-VEC-COMP",
        name: "Tổng hợp và phân tích đại lượng vectơ",
        category: "conceptual_analysis",
        description: "Biểu diễn vectơ trên trục tọa độ và tính độ dài hình học.",
      },
    ],
  },
  {
    id: "dev-b05",
    parent_id: "dev-ch2",
    code: "VL10-B05",
    title: "Bài 5. Tốc độ và vận tốc",
    slug: "bai-5-toc-do-va-van-toc",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description:
      "Tốc độ trung bình, tốc độ tức thời, vận tốc trung bình, vận tốc tức thời và phép cộng vận tốc.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Phân biệt được tốc độ và vận tốc.",
      "Vận dụng được công thức tính tốc độ, vận tốc và tổng hợp hai vận tốc.",
    ],
  },
  {
    id: "dev-b05-t1",
    parent_id: "dev-b05",
    code: "VL10-B05-T1",
    title: "Vận tốc trung bình và tính tương đối của chuyển động",
    slug: "van-toc-trung-binh-va-cong-van-toc",
    node_type: "topic",
    depth: 2,
    sort_order: 1,
    description:
      "Thiết lập công thức v = d/t và công thức cộng vận tốc v₁₃ = v₁₂ + v₂₃ trong chuyển động cùng phương và vuông góc.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Vận dụng được biểu thức v = Δd / Δt và quy tắc cộng vận tốc.",
    ],
    prerequisite_codes: ["VL10-B04-T1"],
    concepts: [
      {
        code: "CON-VL10-VEL",
        name: "Vận tốc trung bình",
        category: "physical_quantity",
        summary: "Thương số giữa độ dịch chuyển và thời gian thực hiện độ dịch chuyển đó.",
        formula_latex: "\\vec{v} = \\frac{\\vec{d}}{t}",
        units: "m/s",
      },
    ],
    skills: [
      {
        code: "SK-UNIT-SI",
        name: "Quy đổi đơn vị chuẩn SI",
        category: "unit_conversion",
        description: "Chuyển đổi linh hoạt km/h ↔ m/s và các bội, ước đơn vị.",
      },
    ],
  },
  {
    id: "dev-b06",
    parent_id: "dev-ch2",
    code: "VL10-B06",
    title: "Bài 6. Thực hành: Đo tốc độ của vật chuyển động",
    slug: "bai-6-thuc-hanh-do-toc-do",
    node_type: "lesson",
    depth: 1,
    sort_order: 3,
    description:
      "Sử dụng đồng hồ bấm giây, cổng quang điện và đồng hồ đo thời gian hiện số để đo tốc độ trung bình và tức thời.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Mô tả và thực hiện được quy trình đo tốc độ bằng cổng quang điện hoặc đồng hồ đo thời gian hiện số.",
    ],
    prerequisite_codes: ["VL10-B03-T1", "VL10-B05-T1"],
  },
  {
    id: "dev-b07",
    parent_id: "dev-ch2",
    code: "VL10-B07",
    title: "Bài 7. Đồ thị độ dịch chuyển - thời gian",
    slug: "bai-7-do-thi-do-dich-chuyen-thoi-gian",
    node_type: "lesson",
    depth: 1,
    sort_order: 4,
    description:
      "Vẽ và đọc đồ thị (d - t) của chuyển động thẳng đều; xác định vận tốc từ hệ số góc của đường biểu diễn.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Tính được vận tốc từ độ dốc của đồ thị độ dịch chuyển – thời gian.",
    ],
    prerequisite_codes: ["VL10-B05-T1"],
  },
  {
    id: "dev-b08",
    parent_id: "dev-ch2",
    code: "VL10-B08",
    title: "Bài 8. Chuyển động biến đổi. Gia tốc",
    slug: "bai-8-chuyen-dong-bien-doi-gia-toc",
    node_type: "lesson",
    depth: 1,
    sort_order: 5,
    description:
      "Khái niệm chuyển động biến đổi và đại lượng vectơ gia tốc đặc trưng cho sự thay đổi vận tốc theo thời gian.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Nêu được ý nghĩa vật lí và công thức xác định gia tốc a = Δv / Δt.",
    ],
    prerequisite_codes: ["VL10-B05-T1"],
  },
  {
    id: "dev-b09",
    parent_id: "dev-ch2",
    code: "VL10-B09",
    title: "Bài 9. Chuyển động thẳng biến đổi đều",
    slug: "bai-9-chuyen-dong-thang-bien-doi-deu",
    node_type: "lesson",
    depth: 1,
    sort_order: 6,
    description:
      "Đồ thị vận tốc - thời gian (v - t) và bộ công thức động học của chuyển động thẳng nhanh dần đều, chậm dần đều.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application", "high_application"],
    learning_objectives: [
      "Vận dụng được bộ công thức v = v₀ + at, d = v₀t + ½at² và v² - v₀² = 2ad.",
      "Tính được độ dịch chuyển và gia tốc từ đồ thị (v - t).",
    ],
    prerequisite_codes: ["VL10-B07", "VL10-B08"],
  },
  {
    id: "dev-b10",
    parent_id: "dev-ch2",
    code: "VL10-B10",
    title: "Bài 10. Sự rơi tự do",
    slug: "bai-10-su-roi-tu-do",
    node_type: "lesson",
    depth: 1,
    sort_order: 7,
    description:
      "Chuyển động chỉ chịu tác dụng của trọng lực (gia tốc rơi tự do g), đặc điểm và công thức rơi tự do.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Giải thích được đặc điểm sự rơi tự do và vận dụng công thức tính vận tốc, độ cao, thời gian rơi.",
    ],
    prerequisite_codes: ["VL10-B09"],
  },
  {
    id: "dev-b11",
    parent_id: "dev-ch2",
    code: "VL10-B11",
    title: "Bài 11. Thực hành: Đo gia tốc rơi tự do",
    slug: "bai-11-thuc-hanh-do-gia-toc-roi-tu-do",
    node_type: "lesson",
    depth: 1,
    sort_order: 8,
    description:
      "Thực hành xác định gia tốc rơi tự do g bằng bộ thí nghiệm đồng hồ đo thời gian hiện số và cổng quang điện.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: [
      "Xác định được giá trị gia tốc rơi tự do và sai số phép đo từ số liệu thực nghiệm.",
    ],
    prerequisite_codes: ["VL10-B03-T1", "VL10-B10"],
  },
  {
    id: "dev-b12",
    parent_id: "dev-ch2",
    code: "VL10-B12",
    title: "Bài 12. Chuyển động ném",
    slug: "bai-12-chuyen-dong-nem",
    node_type: "lesson",
    depth: 1,
    sort_order: 9,
    description:
      "Phân tích chuyển động ném ngang và ném xiên theo hai phương vuông góc (Ox thẳng đều, Oy rơi tự do / biến đổi đều).",
    difficulty_level: 4,
    cognitive_levels: ["comprehension", "application", "high_application"],
    learning_objectives: [
      "Phân tích được chuyển động ném ngang thành hai thành phần độc lập và tính được thời gian bay, tầm xa.",
    ],
    prerequisite_codes: ["VL10-B10"],
  },

  // Chương III: Động lực học
  {
    id: "dev-ch3",
    parent_id: null,
    code: "VL10-CH3",
    title: "Chương III. Động lực học",
    slug: "chuong-3-dong-luc-hoc",
    node_type: "chapter",
    depth: 0,
    sort_order: 3,
    description:
      "Tổng hợp và phân tích lực, ba định luật Newton, các lực cơ học (trọng lực, ma sát, lực cản, lực đẩy Archimedes) và cân bằng vật rắn.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application", "high_application"],
    learning_objectives: [
      "Vận dụng được quy tắc tổng hợp lực và ba định luật Newton để giải thích chuyển động.",
      "Vận dụng được điều kiện cân bằng lực và quy tắc moment lực.",
    ],
  },
  {
    id: "dev-b13",
    parent_id: "dev-ch3",
    code: "VL10-B13",
    title: "Bài 13. Tổng hợp và phân tích lực. Cân bằng lực",
    slug: "bai-13-tong-hop-phan-tich-luc",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description:
      "Quy tắc hình bình hành khi tổng hợp hai lực đồng quy, phân tích lực theo hai phương vuông góc và điều kiện cân bằng chất điểm.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tổng hợp được hai lực đồng quy và xác định điều kiện cân bằng."],
  },
  {
    id: "dev-b14",
    parent_id: "dev-ch3",
    code: "VL10-B14",
    title: "Bài 14. Định luật 1 Newton",
    slug: "bai-14-dinh-luat-1-newton",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description: "Khái niệm quán tính, phát biểu định luật 1 Newton và ý nghĩa về trạng thái chuyển động thẳng đều.",
    difficulty_level: 2,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: ["Phát biểu được định luật 1 Newton và lấy ví dụ minh họa về quán tính."],
    prerequisite_codes: ["VL10-B13"],
  },
  {
    id: "dev-b15",
    parent_id: "dev-ch3",
    code: "VL10-B15",
    title: "Bài 15. Định luật 2 Newton",
    slug: "bai-15-dinh-luat-2-newton",
    node_type: "lesson",
    depth: 1,
    sort_order: 3,
    description: "Mối quan hệ giữa gia tốc, hợp lực tác dụng và khối lượng của vật: a = F / m.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application", "high_application"],
    learning_objectives: ["Vận dụng được phương trình định luật 2 Newton F = ma cho chuyển động trên mặt phẳng ngang và nghiêng."],
    prerequisite_codes: ["VL10-B08", "VL10-B13", "VL10-B14"],
    concepts: [
      {
        code: "CON-VL10-NEWTON2",
        name: "Định luật 2 Newton",
        category: "law_principle",
        summary: "Gia tốc của một vật cùng hướng với hợp lực tác dụng lên vật, độ lớn tỉ lệ thuận với hợp lực và tỉ lệ nghịch với khối lượng.",
        formula_latex: "\\vec{a} = \\frac{\\vec{F}_{hl}}{m}",
        units: "N, kg, m/s²",
      },
    ],
  },
  {
    id: "dev-b16",
    parent_id: "dev-ch3",
    code: "VL10-B16",
    title: "Bài 16. Định luật 3 Newton",
    slug: "bai-16-dinh-luat-3-newton",
    node_type: "lesson",
    depth: 1,
    sort_order: 4,
    description: "Cặp lực và phản lực xuất hiện trong tương tác giữa hai vật.",
    difficulty_level: 2,
    cognitive_levels: ["recognition", "comprehension"],
    learning_objectives: ["Nêu được đặc điểm của cặp lực – phản lực theo định luật 3 Newton."],
    prerequisite_codes: ["VL10-B15"],
  },
  {
    id: "dev-b17",
    parent_id: "dev-ch3",
    code: "VL10-B17",
    title: "Bài 17. Trọng lực và lực căng",
    slug: "bai-17-trong-luc-va-luc-cang",
    node_type: "lesson",
    depth: 1,
    sort_order: 5,
    description: "Đặc điểm trọng lực P = mg, trọng tâm, lực căng dây và lực đàn hồi của dây không dãn.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Phân biệt được khối lượng và trọng lượng; biểu diễn được trọng lực và lực căng dây."],
    prerequisite_codes: ["VL10-B15"],
  },
  {
    id: "dev-b18",
    parent_id: "dev-ch3",
    code: "VL10-B18",
    title: "Bài 18. Lực ma sát",
    slug: "bai-18-luc-ma-sat",
    node_type: "lesson",
    depth: 1,
    sort_order: 6,
    description: "Lực ma sát nghỉ, lực ma sát trượt F_ms = μN, lực ma sát lăn và vai trò trong đời sống.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Vận dụng được biểu thức lực ma sát trượt trong bài toán động lực học."],
    prerequisite_codes: ["VL10-B15", "VL10-B17"],
  },
  {
    id: "dev-b19",
    parent_id: "dev-ch3",
    code: "VL10-B19",
    title: "Bài 19. Lực cản và lực nâng",
    slug: "bai-19-luc-can-va-luc-nang",
    node_type: "lesson",
    depth: 1,
    sort_order: 7,
    description: "Lực cản của chất lưu, lực đẩy Archimedes F_A = ρgV và ứng dụng thực tiễn.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Mô tả được lực cản của nước, không khí và vận dụng công thức lực đẩy Archimedes."],
    prerequisite_codes: ["VL10-B17"],
  },
  {
    id: "dev-b20",
    parent_id: "dev-ch3",
    code: "VL10-B20",
    title: "Bài 20. Một số ví dụ về cách giải các bài toán thuộc phần động lực học",
    slug: "bai-20-bai-toan-dong-luc-hoc",
    node_type: "lesson",
    depth: 1,
    sort_order: 8,
    description: "Quy trình 4 bước giải bài toán động lực học: chọn hệ quy chiếu, phân tích lực, chiếu phương trình Newton 2 và giải.",
    difficulty_level: 4,
    cognitive_levels: ["application", "high_application"],
    learning_objectives: ["Thực hiện thành thạo quy trình giải bài toán vật trượt trên mặt phẳng ngang và mặt phẳng nghiêng."],
    prerequisite_codes: ["VL10-B15", "VL10-B18"],
  },
  {
    id: "dev-b21",
    parent_id: "dev-ch3",
    code: "VL10-B21",
    title: "Bài 21. Moment lực. Cân bằng của vật rắn",
    slug: "bai-21-moment-luc-can-bang-vat-ran",
    node_type: "lesson",
    depth: 1,
    sort_order: 9,
    description: "Moment lực M = F·d, ngẫu lực và điều kiện cân bằng tổng quát của vật rắn có trục quay cố định.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Vận dụng được quy tắc moment lực M = F·d và điều kiện cân bằng vật rắn."],
    prerequisite_codes: ["VL10-B13"],
  },
  {
    id: "dev-b22",
    parent_id: "dev-ch3",
    code: "VL10-B22",
    title: "Bài 22. Thực hành: Tổng hợp lực",
    slug: "bai-22-thuc-hanh-tong-hop-luc",
    node_type: "lesson",
    depth: 1,
    sort_order: 10,
    description: "Thí nghiệm kiểm chứng quy tắc tổng hợp hai lực đồng quy và hai lực song song cùng chiều.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Thiết lập thí nghiệm bảng từ để kiểm chứng quy tắc hình bình hành."],
    prerequisite_codes: ["VL10-B03-T1", "VL10-B13"],
  },

  // Chương IV: Năng lượng, công, công suất
  {
    id: "dev-ch4",
    parent_id: null,
    code: "VL10-CH4",
    title: "Chương IV. Năng lượng, công, công suất",
    slug: "chuong-4-nang-luong-cong-cong-suat",
    node_type: "chapter",
    depth: 0,
    sort_order: 4,
    description:
      "Năng lượng và định luật bảo toàn năng lượng, công cơ học, công suất, động năng, thế năng, cơ năng và hiệu suất.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application", "high_application"],
    learning_objectives: [
      "Vận dụng được biểu thức tính công, công suất, động năng, thế năng trọng trường và định luật bảo toàn cơ năng.",
    ],
  },
  {
    id: "dev-b23",
    parent_id: "dev-ch4",
    code: "VL10-B23",
    title: "Bài 23. Năng lượng. Công cơ học",
    slug: "bai-23-nang-luong-cong-co-hoc",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description: "Sự chuyển hóa năng lượng và công cơ học A = F·d·cosα.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tính được công của lực không đổi và phân biệt công phát động, công cản."],
    prerequisite_codes: ["VL10-B13"],
  },
  {
    id: "dev-b24",
    parent_id: "dev-ch4",
    code: "VL10-B24",
    title: "Bài 24. Công suất",
    slug: "bai-24-cong-suat",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description: "Công suất đặc trưng cho tốc độ sinh công P = A / t và liên hệ với lực, vận tốc.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Vận dụng được công thức tính công suất trung bình và công suất tức thời."],
    prerequisite_codes: ["VL10-B23"],
  },
  {
    id: "dev-b25",
    parent_id: "dev-ch4",
    code: "VL10-B25",
    title: "Bài 25. Động năng, thế năng",
    slug: "bai-25-dong-nang-the-nang",
    node_type: "lesson",
    depth: 1,
    sort_order: 3,
    description: "Động năng W_đ = ½mv² và thế năng trọng trường W_t = mgh.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Vận dụng được định lí động năng và công thức thế năng trọng trường."],
    prerequisite_codes: ["VL10-B23"],
  },
  {
    id: "dev-b26",
    parent_id: "dev-ch4",
    code: "VL10-B26",
    title: "Bài 26. Cơ năng và định luật bảo toàn cơ năng",
    slug: "bai-26-co-nang-va-bao-toan-co-nang",
    node_type: "lesson",
    depth: 1,
    sort_order: 4,
    description: "Tổng động năng và thế năng là cơ năng; bảo toàn cơ năng khi chỉ có trọng lực sinh công.",
    difficulty_level: 4,
    cognitive_levels: ["comprehension", "application", "high_application"],
    learning_objectives: ["Vận dụng được định luật bảo toàn cơ năng để giải các bài toán chuyển động trong trọng trường."],
    prerequisite_codes: ["VL10-B25"],
  },
  {
    id: "dev-b27",
    parent_id: "dev-ch4",
    code: "VL10-B27",
    title: "Bài 27. Hiệu suất",
    slug: "bai-27-hieu-suat",
    node_type: "lesson",
    depth: 1,
    sort_order: 5,
    description: "Năng lượng có ích, năng lượng hao phí và hiệu suất H = (W_ích / W_tp) × 100%.",
    difficulty_level: 2,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tính được hiệu suất động cơ và giải thích ý nghĩa tiết kiệm năng lượng."],
    prerequisite_codes: ["VL10-B24"],
  },

  // Chương V: Động lượng
  {
    id: "dev-ch5",
    parent_id: null,
    code: "VL10-CH5",
    title: "Chương V. Động lượng",
    slug: "chuong-5-dong-luong",
    node_type: "chapter",
    depth: 0,
    sort_order: 5,
    description: "Động lượng, xung lượng của lực, định luật bảo toàn động lượng và thí nghiệm khảo sát va chạm.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application", "high_application"],
    learning_objectives: ["Vận dụng định luật bảo toàn động lượng cho va chạm mềm và va chạm đàn hồi."],
  },
  {
    id: "dev-b28",
    parent_id: "dev-ch5",
    code: "VL10-B28",
    title: "Bài 28. Động lượng",
    slug: "bai-28-dong-luong",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description: "Vectơ động lượng p = mv và xung lượng của lực F·Δt = Δp.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tính được động lượng của vật và hệ hai vật; liên hệ xung lượng với độ biến thiên động lượng."],
    prerequisite_codes: ["VL10-B15"],
  },
  {
    id: "dev-b29",
    parent_id: "dev-ch5",
    code: "VL10-B29",
    title: "Bài 29. Định luật bảo toàn động lượng",
    slug: "bai-29-dinh-luat-bao-toan-dong-luong",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description: "Hệ kín, bảo toàn động lượng trong va chạm mềm, va chạm đàn hồi và chuyển động bằng phản lực.",
    difficulty_level: 4,
    cognitive_levels: ["comprehension", "application", "high_application"],
    learning_objectives: ["Vận dụng định luật bảo toàn động lượng cho các bài toán va chạm một chiều."],
    prerequisite_codes: ["VL10-B28", "VL10-B26"],
  },
  {
    id: "dev-b30",
    parent_id: "dev-ch5",
    code: "VL10-B30",
    title: "Bài 30. Thực hành: Xác định động lượng của vật trước và sau va chạm",
    slug: "bai-30-thuc-hanh-xac-dinh-dong-luong",
    node_type: "lesson",
    depth: 1,
    sort_order: 3,
    description: "Kiểm chứng định luật bảo toàn động lượng trên đệm không khí bằng cổng quang điện.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Đo được vận tốc trước và sau va chạm để kiểm chứng bảo toàn động lượng."],
    prerequisite_codes: ["VL10-B03-T1", "VL10-B29"],
  },

  // Chương VI: Chuyển động tròn đều
  {
    id: "dev-ch6",
    parent_id: null,
    code: "VL10-CH6",
    title: "Chương VI. Chuyển động tròn đều",
    slug: "chuong-6-chuyen-dong-tron-deu",
    node_type: "chapter",
    depth: 0,
    sort_order: 6,
    description: "Động học chuyển động tròn đều (radian, tốc độ góc, chu kì, tần số) và gia tốc, lực hướng tâm.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application"],
    learning_objectives: ["Vận dụng được biểu thức tốc độ góc, gia tốc hướng tâm và lực hướng tâm."],
  },
  {
    id: "dev-b31",
    parent_id: "dev-ch6",
    code: "VL10-B31",
    title: "Bài 31. Động học của chuyển động tròn đều",
    slug: "bai-31-dong-hoc-chuyen-dong-tron-deu",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description: "Độ dịch chuyển góc (radian), tốc độ góc ω, tốc độ v = ωR, chu kì T và tần số f.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tính được tốc độ góc, tốc độ dài, chu kì và tần số trong chuyển động tròn đều."],
    prerequisite_codes: ["VL10-B05-T1"],
  },
  {
    id: "dev-b32",
    parent_id: "dev-ch6",
    code: "VL10-B32",
    title: "Bài 32. Lực hướng tâm và gia tốc hướng tâm",
    slug: "bai-32-luc-huong-tam-va-gia-toc-huong-tam",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description: "Gia tốc hướng tâm a_ht = v²/R = ω²R và vai trò hợp lực đóng vai trò lực hướng tâm F_ht = ma_ht.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Giải thích được bản chất lực hướng tâm là hợp lực giữ vật chuyển động tròn và tính được F_ht."],
    prerequisite_codes: ["VL10-B15", "VL10-B31"],
  },

  // Chương VII: Biến dạng của vật rắn. Áp suất chất lỏng
  {
    id: "dev-ch7",
    parent_id: null,
    code: "VL10-CH7",
    title: "Chương VII. Biến dạng của vật rắn. Áp suất chất lỏng",
    slug: "chuong-7-bien-dang-vat-ran-ap-suat-chat-long",
    node_type: "chapter",
    depth: 0,
    sort_order: 7,
    description: "Biến dạng kéo/nén, định luật Hooke cho lò xo, khối lượng riêng và áp suất chất lỏng.",
    difficulty_level: 3,
    cognitive_levels: ["recognition", "comprehension", "application"],
    learning_objectives: [
      "Vận dụng được định luật Hooke F_đh = k|Δl|.",
      "Vận dụng được công thức khối lượng riêng và áp suất chất lỏng p = p₀ + ρgh.",
    ],
  },
  {
    id: "dev-b33",
    parent_id: "dev-ch7",
    code: "VL10-B33",
    title: "Bài 33. Biến dạng của vật rắn",
    slug: "bai-33-bien-dang-cua-vat-ran",
    node_type: "lesson",
    depth: 1,
    sort_order: 1,
    description: "Biến dạng đàn hồi, biến dạng kéo/nén, giới hạn đàn hồi và định luật Hooke F_đh = k|Δl|.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Nêu được đặc điểm biến dạng đàn hồi và vận dụng định luật Hooke tính độ cứng lò xo."],
    prerequisite_codes: ["VL10-B17"],
  },
  {
    id: "dev-b34",
    parent_id: "dev-ch7",
    code: "VL10-B34",
    title: "Bài 34. Khối lượng riêng. Áp suất chất lỏng",
    slug: "bai-34-khoi-luong-rieng-ap-suat-chat-long",
    node_type: "lesson",
    depth: 1,
    sort_order: 2,
    description: "Khối lượng riêng ρ = m/V, áp suất p = F/S và áp suất phụ thuộc độ sâu trong chất lỏng Δp = ρgΔh.",
    difficulty_level: 3,
    cognitive_levels: ["comprehension", "application"],
    learning_objectives: ["Tính được khối lượng riêng, áp suất tại độ sâu h và độ chênh lệch áp suất trong chất lỏng."],
    prerequisite_codes: ["VL10-B19"],
  },
];

const DEV_NODES: KnowledgeNode[] = SAMPLE_SPECS.map((spec) => ({
  id: spec.id,
  curriculum_id: DEV_SAMPLE_CURRICULUM_ID,
  parent_id: spec.parent_id,
  code: spec.code,
  name: spec.title,
  title: spec.title,
  slug: spec.slug,
  node_type: spec.node_type,
  depth: spec.depth,
  sort_order: spec.sort_order,
  summary: spec.description,
  description: spec.description,
  learning_objectives: spec.learning_objectives,
  key_concepts: spec.concepts ?? [],
  required_skills: spec.skills ?? [],
  difficulty_level: spec.difficulty_level,
  cognitive_levels: spec.cognitive_levels,
  prerequisite_node_ids: (spec.prerequisite_codes ?? [])
    .map((code) => SAMPLE_SPECS.find((s) => s.code === code)?.id)
    .filter((id): id is string => Boolean(id)),
  verification_status: "needs_review",
  source_reference:
    "Dữ liệu mẫu phát triển · SGK Vật lí 10 - Kết nối tri thức với cuộc sống",
  is_active: true,
  created_at: DEV_TIMESTAMP,
  updated_at: DEV_TIMESTAMP,
}));

function normalizeVietnameseSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function isPilotCurriculumMatch(
  educationLevel: EducationLevel,
  grade: number,
  subject: string
): boolean {
  return (
    educationLevel === "high_school" &&
    grade === 10 &&
    (subject === "Vật lý" || subject === "Vật lí")
  );
}

export function queryDevSampleCurricula(
  educationLevel: EducationLevel,
  grade: number,
  subject: string
): Curriculum[] {
  if (isPilotCurriculumMatch(educationLevel, grade, subject)) {
    return [DEV_SAMPLE_CURRICULUM];
  }
  return [];
}

function buildSampleTree(nodes: KnowledgeNode[]): KnowledgeNodeTreeItem[] {
  const map = new Map<string, KnowledgeNodeTreeItem>();
  const roots: KnowledgeNodeTreeItem[] = [];
  for (const n of nodes) {
    map.set(n.id, { ...n, children: [] });
  }
  for (const n of nodes) {
    const item = map.get(n.id)!;
    if (n.parent_id && map.has(n.parent_id)) {
      map.get(n.parent_id)!.children.push(item);
    } else {
      roots.push(item);
    }
  }
  const sortBranch = (items: KnowledgeNodeTreeItem[]) => {
    items.sort(
      (a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code)
    );
    items.forEach((child) => sortBranch(child.children));
  };
  sortBranch(roots);
  return roots;
}

export function queryDevSampleKnowledgeNodes(filters: {
  chapterId?: string;
  nodeType?: KnowledgeNodeType | "";
  verificationStatus?: VerificationStatus | "";
  search?: string;
}): {
  nodes: KnowledgeNode[];
  tree: KnowledgeNodeTreeItem[];
  total: number;
} {
  const byId = new Map(DEV_NODES.map((n) => [n.id, n]));
  const hasFilter = Boolean(
    filters.chapterId ||
      filters.nodeType ||
      filters.verificationStatus ||
      filters.search?.trim()
  );

  if (!hasFilter) {
    return {
      nodes: DEV_NODES,
      tree: buildSampleTree(DEV_NODES),
      total: DEV_NODES.length,
    };
  }

  const normalizedQuery = filters.search?.trim()
    ? normalizeVietnameseSearch(filters.search.trim())
    : "";

  const isUnderChapter = (node: KnowledgeNode, chapterId: string): boolean => {
    let cursor: KnowledgeNode | undefined = node;
    while (cursor) {
      if (cursor.id === chapterId) return true;
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    return false;
  };

  const matchedIds = new Set<string>();
  for (const node of DEV_NODES) {
    if (filters.chapterId && !isUnderChapter(node, filters.chapterId)) continue;
    if (filters.nodeType && node.node_type !== filters.nodeType) continue;
    if (
      filters.verificationStatus &&
      node.verification_status !== filters.verificationStatus
    ) {
      continue;
    }
    if (normalizedQuery) {
      const haystack = normalizeVietnameseSearch(
        [
          node.code,
          node.title,
          node.description ?? "",
          ...node.learning_objectives,
        ].join(" ")
      );
      if (!haystack.includes(normalizedQuery)) continue;
    }

    // Preserve ancestors so tree hierarchy stays intact
    let cur: KnowledgeNode | undefined = node;
    while (cur) {
      matchedIds.add(cur.id);
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
  }

  // Always retain chapter list in nodes when chapterFilter is set? No, return filtered set
  const filteredNodes = DEV_NODES.filter((n) => matchedIds.has(n.id));
  return {
    nodes: filteredNodes,
    tree: buildSampleTree(filteredNodes),
    total: filteredNodes.length,
  };
}

export function getDevSampleNodeDetail(
  nodeId: string
): KnowledgeNodeDetailPayload | null {
  const node = DEV_NODES.find((n) => n.id === nodeId);
  if (!node) return null;
  const spec = SAMPLE_SPECS.find((s) => s.id === nodeId);

  const parentNode = node.parent_id
    ? DEV_NODES.find((n) => n.id === node.parent_id) ?? null
    : null;
  const children = DEV_NODES.filter((n) => n.parent_id === node.id).sort(
    (a, b) => a.sort_order - b.sort_order
  );

  const prerequisites: KnowledgePrerequisiteLink[] = node.prerequisite_node_ids
    .map((preId) => {
      const target = DEV_NODES.find((n) => n.id === preId);
      if (!target) return null;
      return {
        id: `pre-${node.id}-${preId}`,
        curriculum_id: DEV_SAMPLE_CURRICULUM_ID,
        knowledge_node_id: node.id,
        prerequisite_node_id: preId,
        dependency_type: "required" as const,
        rationale: "Kiến thức nền tảng liên quan trực tiếp theo mạch SGK KNTT.",
        node: {
          id: target.id,
          code: target.code,
          title: target.title,
          node_type: target.node_type,
        },
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const dependents: KnowledgePrerequisiteLink[] = DEV_NODES.filter((n) =>
    n.prerequisite_node_ids.includes(node.id)
  ).map((dep) => ({
    id: `dep-${dep.id}-${node.id}`,
    curriculum_id: DEV_SAMPLE_CURRICULUM_ID,
    knowledge_node_id: dep.id,
    prerequisite_node_id: node.id,
    dependency_type: "required",
    rationale: null,
    node: {
      id: dep.id,
      code: dep.code,
      title: dep.title,
      node_type: dep.node_type,
    },
  }));

  return {
    node,
    curriculum: DEV_SAMPLE_CURRICULUM,
    parent: parentNode
      ? {
          id: parentNode.id,
          code: parentNode.code,
          title: parentNode.title,
          node_type: parentNode.node_type,
        }
      : null,
    children: children.map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      node_type: c.node_type,
    })),
    structured_objectives: spec?.structured_objectives ?? [],
    concepts: spec?.concepts ?? [],
    skills: spec?.skills ?? [],
    prerequisites,
    dependents,
    sources: [DEV_SAMPLE_SOURCE],
  };
}
