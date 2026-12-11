import type { SubjectCurriculumBlueprint } from "./curriculumBuilder";

export const SUBJECTS_PART_1_BLUEPRINTS: SubjectCurriculumBlueprint[] = [
  // 1. TOÁN HỌC — THPT Lớp 10 (Kết nối tri thức)
  {
    curriculumId: "curr-toan-10-kntt",
    code: "TOAN10-KNTT",
    title: "Toán học 10 · Kết nối tri thức với cuộc sống",
    subject: "Toán học",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description:
      "Mệnh đề, tập hợp, hệ bất phương trình bậc nhất hai ẩn, hàm số bậc hai và vectơ trong mặt phẳng.",
    diagnosticTitle: "Đánh giá năng lực Toán 10 · Mệnh đề, Hàm số & Vectơ",
    diagnosticDescription:
      "Kiểm tra nhanh tư duy logic mệnh đề, tập hợp số thực và hàm số bậc hai (nội dung tham khảo GDPT 2018).",
    chapters: [
      {
        code: "TOAN10-C1",
        title: "Chương I. Mệnh đề và Tập hợp",
        summary: "Nền tảng suy luận toán học và các phép toán trên tập hợp số.",
        lessons: [
          {
            slug: "toan10-b1-menh-de",
            code: "TOAN10-B01",
            title: "Bài 1. Mệnh đề và Mệnh đề chứa biến",
            summary:
              "Phân biệt mệnh đề đúng/sai, mệnh đề phủ định, mệnh đề kéo theo và điều kiện cần và đủ.",
            objectives: [
              "Nhận biết một câu khẳng định có phải là mệnh đề toán học hay không.",
              "Lập được mệnh đề phủ định, mệnh đề đảo và xét đúng sai.",
              "Vận dụng ký hiệu ∀ (với mọi) và ∃ (tồn tại) đúng ngữ cảnh.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "LOGIC-IMPLY",
              name: "Mệnh đề kéo theo & Phủ định lượng từ",
              latex: "\\neg(\\forall x \\in X, P(x)) \\equiv \\exists x \\in X, \\neg P(x)",
              units: "Logic mệnh đề",
              description:
                "Mệnh đề kéo theo P => Q chỉ sai khi P đúng và Q sai. Phủ định của 'với mọi' là 'tồn tại' phần tử không thỏa mãn.",
              variables: [
                { symbol: "P, Q", name: "Các mệnh đề toán học", unit: "Đúng/Sai" },
                { symbol: "∀", name: "Lượng từ với mọi", unit: "Ký hiệu" },
                { symbol: "∃", name: "Lượng từ tồn tại", unit: "Ký hiệu" },
              ],
              usageExample: {
                problem: "Tìm mệnh đề phủ định của P: '∀x ∈ ℝ, x² + 1 > 0'.",
                solutionSteps: [
                  "Đổi lượng từ ∀ thành ∃.",
                  "Phủ định biểu thức x² + 1 > 0 thành x² + 1 ≤ 0.",
                ],
                result: "¬P: '∃x ∈ ℝ, x² + 1 ≤ 0' (mệnh đề sai).",
              },
            },
            theoryHeading: "Khái niệm mệnh đề và các phép toán logic",
            theoryParagraphs: [
              "Mệnh đề là một câu khẳng định có tính đúng hoặc sai xác định, không thể vừa đúng vừa sai. Các câu hỏi, câu cảm thán hay câu chứa biến chưa gán giá trị không phải là mệnh đề.",
              "Khi viết P => Q, ta gọi P là giả thiết và Q là kết luận. Nếu cả P => Q và Q => P đều đúng, ta nói P và Q là hai mệnh đề tương đương (P <=> Q).",
            ],
            theoryBullets: [
              "Mệnh đề phủ định của P ký hiệu là P̄ (hoặc ¬P), có tính đúng/sai ngược với P.",
              "P là điều kiện đủ để có Q; Q là điều kiện cần để có P.",
              "Phủ định của ∃x ∈ X, P(x) là ∀x ∈ X, ¬P(x).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Xét tính đúng sai và lập mệnh đề đảo",
              problemStatement:
                "Cho P(n): 'n chia hết cho 6' và Q(n): 'n chia hết cho 3' (với n ∈ ℕ). Xét P => Q và mệnh đề đảo Q => P.",
              givenData: ["n ∈ ℕ", "P(n): 6 | n", "Q(n): 3 | n"],
              steps: [
                {
                  stepNumber: 1,
                  title: "Xét mệnh đề thuận P => Q",
                  explanation:
                    "Mọi số tự nhiên chia hết cho 6 đều viết được dạng 6k = 3(2k), nên chắc chắn chia hết cho 3. Vậy P => Q ĐÚNG.",
                },
                {
                  stepNumber: 2,
                  title: "Xét mệnh đề đảo Q => P",
                  explanation:
                    "Thử n = 9: 9 chia hết cho 3 (Q đúng) nhưng 9 không chia hết cho 6 (P sai). Phản ví dụ n = 9 chứng tỏ Q => P SAI.",
                },
              ],
              finalAnswer: "P => Q đúng; mệnh đề đảo Q => P sai.",
              commonMistake:
                "Nhầm lẫn chiều suy luận: thấy P => Q đúng liền kết luận ngay Q => P cũng đúng.",
            },
            flashcards: [
              {
                front: "Khi nào mệnh đề kéo theo P => Q sai?",
                back: "Chỉ sai duy nhất khi P đúng và Q sai.",
                hint: "Kiểm tra bảng chân trị của phép kéo theo.",
              },
              {
                front: "Phủ định của '∀x ∈ ℝ, x² ≥ 0' là gì?",
                back: "'∃x ∈ ℝ, x² < 0'.",
              },
            ],
            quickCheck: {
              prompt: "Trong các câu sau, câu nào KHÔNG phải là mệnh đề toán học?",
              options: [
                { id: "A", label: "A", text: "Số 17 là số nguyên tố." },
                { id: "B", label: "B", text: "x + 3 > 5." },
                { id: "C", label: "C", text: "Tổng hai góc nhọn trong tam giác vuông bằng 90°." },
                { id: "D", label: "D", text: "Phương trình x² + 1 = 0 có nghiệm thực." },
              ],
              correctAnswer: "B",
              explanation:
                "'x + 3 > 5' là mệnh đề chứa biến: tính đúng sai phụ thuộc giá trị của x nên chưa phải mệnh đề.",
            },
            summaryTakeaways: [
              "Phân biệt rõ mệnh đề (có tính đúng/sai cố định) với mệnh đề chứa biến.",
              "Để bác bỏ mệnh đề ∀x, P(x), chỉ cần chỉ ra 1 phản ví dụ.",
            ],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "Phủ định của mệnh đề '∀x ∈ ℝ, x² - 2x + 2 > 0' là:",
                options: [
                  { id: "A", label: "A", text: "∃x ∈ ℝ, x² - 2x + 2 ≤ 0" },
                  { id: "B", label: "B", text: "∀x ∈ ℝ, x² - 2x + 2 ≤ 0" },
                  { id: "C", label: "C", text: "∃x ∈ ℝ, x² - 2x + 2 < 0" },
                  { id: "D", label: "D", text: "∃x ∈ ℝ, x² - 2x + 2 ≥ 0" },
                ],
                correctAnswer: "A",
                explanation:
                  "Phủ định của ∀ là ∃ và phủ định của dấu '>' là '≤'.",
                errorTag: "conceptual_misunderstanding",
              },
              {
                questionType: "true_false",
                cognitiveLevel: "recognition",
                difficulty: 1,
                prompt:
                  "Đúng hay Sai: Nếu P => Q đúng và Q => P sai thì P và Q là hai mệnh đề tương đương.",
                correctAnswer: "false",
                explanation:
                  "Hai mệnh đề tương đương khi và chỉ khi cả P => Q và Q => P cùng đúng.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
          {
            slug: "toan10-b2-tap-hop",
            code: "TOAN10-B02",
            title: "Bài 2. Tập hợp và Các phép toán trên tập hợp",
            summary:
              "Biểu diễn khoảng, đoạn, nửa khoảng và thực hiện phép giao, hợp, hiệu tập hợp số thực.",
            objectives: [
              "Biết cách viết tập hợp và ký hiệu khoảng (a; b), đoạn [a; b].",
              "Tìm được A ∩ B, A ∪ B, A \\ B trên trục số thực.",
            ],
            estimatedMinutes: 30,
            difficultyLevel: 2,
            formula: {
              code: "SET-OPS",
              name: "Phép toán tập hợp",
              latex: "A \\cap B = \\{x \\mid x \\in A \\text{ và } x \\in B\\};\\quad A \\setminus B = \\{x \\mid x \\in A \\text{ và } x \\notin B\\}",
              units: "Tập hợp số thực",
              description: "Sử dụng trục số để xác định chính xác đầu mút ngoặc tròn '(' hay ngoặc vuông '['.",
              variables: [
                { symbol: "∩", name: "Giao của hai tập hợp", unit: "Phép toán" },
                { symbol: "∪", name: "Hợp của hai tập hợp", unit: "Phép toán" },
                { symbol: "\\", name: "Hiệu tập hợp A trừ B", unit: "Phép toán" },
              ],
              usageExample: {
                problem: "Cho A = [-2; 4) và B = (1; 6]. Tìm A ∩ B.",
                solutionSteps: [
                  "Vẽ trục số đánh dấu [-2; 4) và (1; 6].",
                  "Lấy phần chung: lớn hơn 1 và nhỏ hơn 4.",
                ],
                result: "A ∩ B = (1; 4).",
              },
            },
            theoryHeading: "Khoảng, đoạn và phép toán trên trục số",
            theoryParagraphs: [
              "Khi giải bất phương trình hoặc biểu diễn miền xác định, ta thường xuyên làm việc với tập con của ℝ như đoạn [a; b], khoảng (a; b) và nửa khoảng [a; b).",
              "Ngoặc vuông thể hiện giá trị đầu mút thuộc tập hợp; ngoặc tròn thể hiện đầu mút không thuộc tập hợp.",
            ],
            theoryBullets: [
              "Giao A ∩ B lấy phần tử thuộc cả A và B.",
              "Hợp A ∪ B lấy phần tử thuộc A hoặc B.",
              "Hiệu A \\ B lấy phần tử thuộc A nhưng không thuộc B (chú ý đảo ngoặc tại biên của B).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tính A \\ B với tập hợp số thực",
              problemStatement: "Cho A = (-∞; 5] và B = [2; 8). Tìm A \\ B.",
              givenData: ["A = (-∞; 5]", "B = [2; 8)"],
              steps: [
                {
                  stepNumber: 1,
                  title: "Xác định phần thuộc A nhưng bỏ phần thuộc B",
                  explanation: "Các số ≤ 5 nhưng không nằm trong [2; 8) tức là nhỏ hơn hẳn 2.",
                },
                {
                  stepNumber: 2,
                  title: "Kiểm tra đầu mút x = 2",
                  explanation: "Vì 2 ∈ B nên khi trừ B, số 2 bị loại bỏ -> dùng ngoặc tròn tại 2.",
                },
              ],
              finalAnswer: "A \\ B = (-∞; 2).",
              commonMistake: "Giữ nhầm ngoặc vuông thành (-∞; 2] trong khi số 2 nằm trong B.",
            },
            flashcards: [
              {
                front: "Phần bù của A trong ℝ ký hiệu thế nào?",
                back: "C_ℝ A = ℝ \\ A.",
              },
              {
                front: "[-1; 3] ∩ (3; 5] bằng gì?",
                back: "Tập rỗng ∅ vì 3 không thuộc (3; 5].",
              },
            ],
            quickCheck: {
              prompt: "Cho A = [-1; 4] và B = (2; 7). Tập hợp A ∩ B là:",
              options: [
                { id: "A", label: "A", text: "[2; 4]" },
                { id: "B", label: "B", text: "(2; 4]" },
                { id: "C", label: "C", text: "[-1; 7)" },
                { id: "D", label: "D", text: "(2; 4)" },
              ],
              correctAnswer: "B",
              explanation: "2 không thuộc B nên dùng (2; còn 4 thuộc cả A và B nên dùng 4].",
            },
            summaryTakeaways: [
              "Luôn kiểm tra kỹ các đầu mút khi thực hiện phép hiệu A \\ B.",
              "Trục số giúp tránh sai sót với vô cực và ngoặc tròn/vuông.",
            ],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt:
                  "Tập hợp A = {1; 2; 3; 4} có bao nhiêu phần tử thuộc B = {2; 4; 6} (tức số phần tử của A ∩ B)? Nhập một số nguyên.",
                correctAnswer: "2",
                acceptedAliases: ["2 phần tử"],
                explanation: "A ∩ B = {2; 4}, có 2 phần tử.",
                errorTag: "calculation_error",
              },
            ],
          },
        ],
      },
      {
        code: "TOAN10-C2",
        title: "Chương II. Hàm số bậc hai và Đồ thị",
        summary: "Khảo sát parabol y = ax² + bx + c, đỉnh và trục đối xứng.",
        lessons: [
          {
            slug: "toan10-b3-ham-so-bac-hai",
            code: "TOAN10-B03",
            title: "Bài 3. Hàm số bậc hai y = ax² + bx + c (a ≠ 0)",
            summary: "Xác định tọa độ đỉnh Parabol, trục đối xứng và khoảng đồng biến/nghịch biến.",
            objectives: [
              "Tính được tọa độ đỉnh I(-b/2a; -Δ/4a).",
              "Lập bảng biến thiên và nhận biết bề lõm parabol theo dấu hệ số a.",
            ],
            estimatedMinutes: 30,
            difficultyLevel: 3,
            formula: {
              code: "QUAD-VERTEX",
              name: "Đỉnh Parabol y = ax² + bx + c",
              latex: "I\\left(-\\frac{b}{2a}; -\\frac{\\Delta}{4a}\\right),\\quad \\Delta = b^2 - 4ac",
              units: "Tọa độ (x; y)",
              description: "Trục đối xứng là đường thẳng x = -b / (2a).",
              variables: [
                { symbol: "a", name: "Hệ số bậc hai (a ≠ 0)", unit: "Hằng số" },
                { symbol: "-b/(2a)", name: "Hoành độ đỉnh", unit: "Số thực" },
              ],
              usageExample: {
                problem: "Tìm tọa độ đỉnh của (P): y = x² - 4x + 1.",
                solutionSteps: [
                  "x_I = -(-4) / (2·1) = 2.",
                  "y_I = 2² - 4·2 + 1 = -3.",
                ],
                result: "Đỉnh I(2; -3).",
              },
            },
            theoryHeading: "Tính chất và đồ thị hàm số bậc hai",
            theoryParagraphs: [
              "Đồ thị hàm số y = ax² + bx + c (a ≠ 0) là một đường parabol có đỉnh I(-b/2a; f(-b/2a)) và trục đối xứng x = -b/2a.",
              "Nếu a > 0, parabol quay bề lõm lên trên và đạt giá trị nhỏ nhất tại đỉnh. Nếu a < 0, parabol quay bề lõm xuống dưới và đạt giá trị lớn nhất tại đỉnh.",
            ],
            theoryBullets: [
              "a > 0: nghịch biến trên (-∞; -b/2a), đồng biến trên (-b/2a; +∞).",
              "a < 0: đồng biến trên (-∞; -b/2a), nghịch biến trên (-b/2a; +∞).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tìm khoảng đồng biến của parabol",
              problemStatement: "Cho hàm số y = -2x² + 8x - 3. Tìm khoảng đồng biến.",
              givenData: ["a = -2 < 0", "b = 8", "c = -3"],
              steps: [
                {
                  stepNumber: 1,
                  title: "Tìm hoành độ đỉnh",
                  expression: "x_I = -8 / (2 · (-2)) = 2",
                  explanation: "Trục đối xứng là x = 2.",
                },
                {
                  stepNumber: 2,
                  title: "Xác định chiều biến thiên theo dấu a",
                  explanation: "Do a = -2 < 0 nên hàm số đồng biến trên (-∞; 2).",
                },
              ],
              finalAnswer: "Hàm số đồng biến trên khoảng (-∞; 2).",
              commonMistake: "Quên dấu trừ ở công thức x_I = -b/(2a) hoặc nhầm chiều đồng biến khi a < 0.",
            },
            flashcards: [
              {
                front: "Công thức hoành độ đỉnh parabol y = ax² + bx + c là gì?",
                back: "x_I = -b / (2a).",
              },
            ],
            quickCheck: {
              prompt: "Trục đối xứng của parabol y = 2x² - 6x + 5 là đường thẳng:",
              options: [
                { id: "A", label: "A", text: "x = 3" },
                { id: "B", label: "B", text: "x = 1,5" },
                { id: "C", label: "C", text: "x = -1,5" },
                { id: "D", label: "D", text: "x = 2" },
              ],
              correctAnswer: "B",
              explanation: "x = -(-6)/(2·2) = 6/4 = 1,5.",
            },
            summaryTakeaways: [
              "Nắm chắc trục đối xứng x = -b/(2a) và giá trị cực trị tại đỉnh.",
            ],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Giá trị nhỏ nhất của hàm số y = x² - 6x + 11 trên ℝ bằng:",
                options: [
                  { id: "A", label: "A", text: "2" },
                  { id: "B", label: "B", text: "3" },
                  { id: "C", label: "C", text: "11" },
                  { id: "D", label: "D", text: "1" },
                ],
                correctAnswer: "A",
                explanation: "Đỉnh tại x = 3 -> y_min = 3² - 6·3 + 11 = 2.",
                errorTag: "mathematical_transformation",
              },
            ],
          },
        ],
      },
    ],
  },

  // TOÁN HỌC — THCS Lớp 8
  {
    curriculumId: "curr-toan-8-kntt",
    code: "TOAN8-KNTT",
    title: "Toán học 8 · Kết nối tri thức với cuộc sống",
    subject: "Toán học",
    grade: 8,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Hằng đẳng thức đáng nhớ, phân tích đa thức thành nhân tử và định lí Thalès.",
    diagnosticTitle: "Chẩn đoán Toán 8 · Hằng đẳng thức & Đa thức",
    diagnosticDescription: "Đánh giá kỹ năng biến đổi hằng đẳng thức và rút gọn đa thức (GDPT 2018).",
    chapters: [
      {
        code: "TOAN8-C1",
        title: "Chương I. Hằng đẳng thức đáng nhớ",
        summary: "7 hằng đẳng thức cơ bản và ứng dụng phân tích đa thức.",
        lessons: [
          {
            slug: "toan8-b1-hang-dang-thuc",
            code: "TOAN8-B01",
            title: "Bài 1. Bình phương của một tổng, một hiệu & Hiệu hai bình phương",
            summary: "Vận dụng (A ± B)² và A² - B² để khai triển và tính nhanh.",
            objectives: [
              "Viết chính xác và khai triển được (A + B)², (A - B)² và A² - B².",
              "Tính nhanh giá trị biểu thức số học nhờ hằng đẳng thức.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "ID-2",
              name: "Hiệu hai bình phương & Bình phương tổng/hiệu",
              latex: "(A \\pm B)^2 = A^2 \\pm 2AB + B^2;\\quad A^2 - B^2 = (A - B)(A + B)",
              units: "Đại số",
              description: "Chú ý hệ số 2AB ở giữa khi khai triển bình phương.",
              variables: [{ symbol: "A, B", name: "Các biểu thức đại số", unit: "Biểu thức" }],
              usageExample: {
                problem: "Tính nhanh 99² - 1.",
                solutionSteps: ["99² - 1² = (99 - 1)(99 + 1) = 98 · 100"],
                result: "9800",
              },
            },
            theoryHeading: "Ba hằng đẳng thức bậc hai cốt lõi",
            theoryParagraphs: [
              "Hằng đẳng thức giúp biến đổi nhanh tích thành tổng hoặc tổng thành tích mà không cần nhân từng hạng tử thủ công.",
            ],
            theoryBullets: [
              "(A + B)² = A² + 2AB + B².",
              "(A - B)² = A² - 2AB + B².",
              "A² - B² = (A - B)(A + B).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Rút gọn biểu thức",
              problemStatement: "Rút gọn P = (x + 3)² - (x - 3)(x + 3).",
              givenData: ["P = (x + 3)² - (x² - 9)"],
              steps: [
                {
                  stepNumber: 1,
                  title: "Khai triển từng phần",
                  expression: "(x + 3)² = x² + 6x + 9; (x - 3)(x + 3) = x² - 9",
                  explanation: "Áp dụng đồng thời hai hằng đẳng thức.",
                },
                {
                  stepNumber: 2,
                  title: "Trừ và rút gọn",
                  expression: "P = x² + 6x + 9 - x² + 9 = 6x + 18",
                  explanation: "Đổi dấu đúng khi bỏ ngoặc có dấu trừ phía trước.",
                },
              ],
              finalAnswer: "P = 6x + 18.",
              commonMistake: "Quên hạng tử 2AB khi khai triển (x + 3)² thành x² + 9.",
            },
            flashcards: [
              { front: "(2x - 1)² bằng gì?", back: "4x² - 4x + 1." },
            ],
            quickCheck: {
              prompt: "Khai triển biểu thức (x - 5)² ta được:",
              options: [
                { id: "A", label: "A", text: "x² - 25" },
                { id: "B", label: "B", text: "x² - 5x + 25" },
                { id: "C", label: "C", text: "x² - 10x + 25" },
                { id: "D", label: "D", text: "x² + 10x + 25" },
              ],
              correctAnswer: "C",
              explanation: "(x - 5)² = x² - 2·x·5 + 5² = x² - 10x + 25.",
            },
            summaryTakeaways: ["Luôn kiểm tra dấu và hệ số 2AB trong (A ± B)²."],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Tính giá trị của 102² - 2² (nhập kết quả số nguyên).",
                correctAnswer: "10400",
                explanation: "102² - 2² = (102 - 2)(102 + 2) = 100 · 104 = 10400.",
                errorTag: "calculation_error",
              },
            ],
          },
        ],
      },
    ],
  },

  // 2. VẬT LÝ — THPT Lớp 10 (Kết nối tri thức)
  {
    curriculumId: "curr-vatly-10-kntt",
    code: "VL10-KNTT",
    title: "Vật lý 10 · Kết nối tri thức với cuộc sống",
    subject: "Vật lý",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Động học, động lực học Newton, công, năng lượng, công suất và động lượng.",
    diagnosticTitle: "Chẩn đoán Vật lý 10 · Động học & Định luật Newton",
    diagnosticDescription:
      "Đánh giá phân biệt quãng đường/độ dịch chuyển, chuyển động biến đổi đều và 3 định luật Newton.",
    chapters: [
      {
        code: "VL10-C2",
        title: "Chương II. Động học",
        summary: "Mô tả chuyển động thẳng, vận tốc tức thời và gia tốc.",
        lessons: [
          {
            slug: "vl10-b4-do-dich-chuyen",
            code: "VL10-B04",
            title: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
            summary:
              "Phân biệt đại lượng vô hướng (quãng đường) và đại lượng vectơ (độ dịch chuyển).",
            objectives: [
              "Phân biệt được tốc độ trung bình và vận tốc trung bình.",
              "Tính được độ dịch chuyển tổng hợp khi đổi hướng.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "VL10-VEL",
              name: "Vận tốc trung bình & Tốc độ trung bình",
              latex: "\\vec{v} = \\frac{\\vec{d}}{t};\\quad v_{tb} = \\frac{s}{t}",
              units: "m/s (hoặc km/h)",
              description: "Độ dịch chuyển d nối từ điểm đầu tới điểm cuối; quãng đường s là độ dài quỹ đạo thực tế.",
              variables: [
                { symbol: "d", name: "Độ lớn độ dịch chuyển", unit: "m" },
                { symbol: "s", name: "Quãng đường đi được", unit: "m" },
                { symbol: "t", name: "Khoảng thời gian", unit: "s" },
              ],
              usageExample: {
                problem: "Đi thẳng 400 m về phía Đông rồi quay lại 100 m về phía Tây trong 100 s. Tìm s và d.",
                solutionSteps: ["s = 400 + 100 = 500 m", "d = 400 - 100 = 300 m (hướng Đông)"],
                result: "v_tb = 5 m/s; độ lớn vận tốc v = 3 m/s.",
              },
            },
            theoryHeading: "Quãng đường đi được và độ dịch chuyển",
            theoryParagraphs: [
              "Quãng đường đi được (s) chỉ phụ thuộc độ dài đường đi và luôn không âm. Độ dịch chuyển (vectơ d) chỉ phụ thuộc vị trí đầu và vị trí cuối.",
              "Chỉ khi vật chuyển động thẳng và không đổi chiều thì độ lớn độ dịch chuyển mới bằng quãng đường đi được (d = s).",
            ],
            theoryBullets: [
              "Độ dịch chuyển có thể âm, dương hoặc bằng 0 (khi quay về vị trí ban đầu).",
              "1 m/s = 3,6 km/h.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Chuyển động vuông góc",
              problemStatement: "Một người đi bộ 3 km về hướng Bắc rồi rẽ sang hướng Đông đi thêm 4 km. Tìm quãng đường và độ lớn độ dịch chuyển.",
              givenData: ["d₁ = 3 km (Bắc)", "d₂ = 4 km (Đông)"],
              steps: [
                { stepNumber: 1, title: "Tính quãng đường", expression: "s = 3 + 4 = 7 km", explanation: "Cộng trực tiếp độ dài các đoạn." },
                { stepNumber: 2, title: "Tính độ dịch chuyển bằng Pytago", expression: "d = √(3² + 4²) = 5 km", explanation: "Hai đoạn vuông góc tạo thành tam giác vuông." },
              ],
              finalAnswer: "Quãng đường 7 km; độ lớn độ dịch chuyển 5 km.",
              commonMistake: "Cộng đại số 3 + 4 = 7 km cho độ dịch chuyển dù hai vectơ vuông góc.",
            },
            flashcards: [
              { front: "Khi vật đi hết 1 vòng tròn quay lại chỗ cũ thì độ dịch chuyển bằng bao nhiêu?", back: "Bằng 0 m." },
            ],
            quickCheck: {
              prompt: "Vật chuyển động thẳng đổi chiều thì khẳng định nào sau đây đúng?",
              options: [
                { id: "A", label: "A", text: "Độ lớn độ dịch chuyển luôn bằng quãng đường." },
                { id: "B", label: "B", text: "Quãng đường lớn hơn độ lớn độ dịch chuyển." },
                { id: "C", label: "C", text: "Quãng đường có thể âm." },
                { id: "D", label: "D", text: "Độ dịch chuyển là đại lượng vô hướng." },
              ],
              correctAnswer: "B",
              explanation: "Khi đổi chiều, vật đi lặp lại đoạn đường nên s > |d|.",
            },
            summaryTakeaways: ["Phân biệt s (vô hướng, ≥ 0) với d (vectơ đầu -> cuối)."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Một xe chạy 6 km về phía Đông rồi quay đầu chạy 2 km về phía Tây. Độ lớn độ dịch chuyển của xe là:",
                options: [
                  { id: "A", label: "A", text: "8 km" },
                  { id: "B", label: "B", text: "4 km" },
                  { id: "C", label: "C", text: "6 km" },
                  { id: "D", label: "D", text: "2 km" },
                ],
                correctAnswer: "B",
                explanation: "6 - 2 = 4 km về phía Đông.",
                errorTag: "conceptual_misunderstanding",
              },
              {
                questionType: "short_answer",
                cognitiveLevel: "comprehension",
                difficulty: 1,
                prompt: "Đổi tốc độ 72 km/h sang đơn vị m/s (chỉ nhập số).",
                correctAnswer: "20",
                acceptedAliases: ["20 m/s"],
                explanation: "72 / 3,6 = 20 m/s.",
                errorTag: "unit_conversion",
              },
            ],
          },
          {
            slug: "vl10-b14-dinh-luat-newton",
            code: "VL10-B14",
            title: "Bài 14–15. Định luật I & II Newton",
            summary: "Mối liên hệ giữa hợp lực, khối lượng (quán tính) và gia tốc.",
            objectives: [
              "Phát biểu được định luật I và II Newton.",
              "Tính được gia tốc hoặc hợp lực bằng công thức F = m·a.",
            ],
            estimatedMinutes: 30,
            difficultyLevel: 3,
            formula: {
              code: "VL10-N2",
              name: "Định luật II Newton",
              latex: "\\vec{a} = \\frac{\\vec{F}_{hl}}{m} \\iff \\vec{F}_{hl} = m\\vec{a}",
              units: "F: N (Newton), m: kg, a: m/s²",
              description: "Gia tốc cùng hướng với hợp lực, tỉ lệ thuận với hợp lực và tỉ lệ nghịch với khối lượng.",
              variables: [
                { symbol: "F_hl", name: "Hợp lực tác dụng", unit: "N" },
                { symbol: "m", name: "Khối lượng vật", unit: "kg" },
                { symbol: "a", name: "Gia tốc vật", unit: "m/s²" },
              ],
              usageExample: {
                problem: "Hợp lực 12 N tác dụng lên vật 3 kg đứng yên. Tính gia tốc.",
                solutionSteps: ["a = F / m = 12 / 3 = 4 m/s²."],
                result: "a = 4 m/s².",
              },
            },
            theoryHeading: "Quán tính và Định luật II Newton",
            theoryParagraphs: [
              "Định luật I Newton (quán tính): Nếu không chịu lực nào hoặc hợp lực bằng 0, vật đang đứng yên sẽ tiếp tục đứng yên, vật đang chuyển động sẽ tiếp tục chuyển động thẳng đều.",
              "Khối lượng là đại lượng đặc trưng cho mức quán tính của vật: vật có khối lượng càng lớn thì càng khó thay đổi vận tốc.",
            ],
            theoryBullets: [
              "Lực không phải nguyên nhân duy trì chuyển động, mà là nguyên nhân gây ra gia tốc (biến đổi vận tốc).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tính gia tốc khi có lực ma sát",
              problemStatement: "Kéo vật khối lượng m = 2 kg trên mặt ngang với lực kéo 10 N, lực ma sát cản trở là 4 N. Tính gia tốc.",
              givenData: ["m = 2 kg", "F_k = 10 N", "F_ms = 4 N"],
              steps: [
                { stepNumber: 1, title: "Tính hợp lực theo phương ngang", expression: "F_hl = 10 - 4 = 6 N", explanation: "Hai lực ngược chiều nhau." },
                { stepNumber: 2, title: "Áp dụng định luật II Newton", expression: "a = 6 / 2 = 3 m/s²", explanation: "Chia hợp lực cho khối lượng." },
              ],
              finalAnswer: "a = 3 m/s².",
              commonMistake: "Quên trừ lực ma sát, lấy thẳng 10 / 2 = 5 m/s².",
            },
            flashcards: [
              { front: "1 Newton bằng bao nhiêu kg·m/s²?", back: "1 N = 1 kg·m/s²." },
            ],
            quickCheck: {
              prompt: "Nếu tăng hợp lực tác dụng lên vật gấp 2 lần và giữ nguyên khối lượng thì gia tốc thay đổi thế nào?",
              options: [
                { id: "A", label: "A", text: "Giảm đi 2 lần" },
                { id: "B", label: "B", text: "Tăng gấp 2 lần" },
                { id: "C", label: "C", text: "Không đổi" },
                { id: "D", label: "D", text: "Tăng 4 lần" },
              ],
              correctAnswer: "B",
              explanation: "a = F/m nên a tỉ lệ thuận với F khi m không đổi.",
            },
            summaryTakeaways: ["F_hl = 0 <=> a = 0 (đứng yên hoặc thẳng đều)."],
            questions: [
              {
                questionType: "true_false",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "Đúng hay Sai: Vật chuyển động thẳng đều khi hợp lực tác dụng lên vật khác 0 và không đổi.",
                correctAnswer: "false",
                explanation: "Hợp lực khác 0 sẽ gây gia tốc a ≠ 0 nên vận tốc thay đổi, không thể thẳng đều.",
                errorTag: "phenomenon_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // VẬT LÝ (KHTN) — THCS Lớp 8
  {
    curriculumId: "curr-vatly-8-kntt",
    code: "KHTN8-VL-KNTT",
    title: "KHTN 8 (Phần Vật lý) · Kết nối tri thức",
    subject: "Vật lý",
    grade: 8,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Khối lượng riêng, áp suất chất lỏng – chất khí và lực đẩy Archimedes.",
    diagnosticTitle: "Chẩn đoán Vật lý 8 · Áp suất & Lực đẩy Archimedes",
    diagnosticDescription: "Kiểm tra công thức p = F/S và lực đẩy Archimedes F_A = d·V.",
    chapters: [
      {
        code: "VL8-C1",
        title: "Chương Áp suất & Lực đẩy Archimedes",
        summary: "Áp lực, áp suất và điều kiện nổi chìm của vật trong chất lỏng.",
        lessons: [
          {
            slug: "vl8-b1-ap-suat",
            code: "VL8-B01",
            title: "Bài 1. Áp suất trên một bề mặt & Lực đẩy Archimedes",
            summary: "Hiểu tác dụng của áp lực lên diện tích bị ép và lực đẩy chất lỏng.",
            objectives: [
              "Tính được áp suất p = F / S với đơn vị Pa (N/m²).",
              "Tính được lực đẩy Archimedes F_A = d · V.",
            ],
            estimatedMinutes: 20,
            difficultyLevel: 2,
            formula: {
              code: "VL8-PRES",
              name: "Áp suất & Lực đẩy Archimedes",
              latex: "p = \\frac{F}{S};\\quad F_A = d \\cdot V",
              units: "p: Pa (N/m²), F_A: N",
              description: "Muốn tăng áp suất thì tăng áp lực F hoặc giảm diện tích bị ép S.",
              variables: [
                { symbol: "F", name: "Áp lực vuông góc", unit: "N" },
                { symbol: "S", name: "Diện tích bị ép", unit: "m²" },
              ],
              usageExample: {
                problem: "Áp lực 500 N đè lên diện tích 0,25 m². Tính áp suất.",
                solutionSteps: ["p = 500 / 0,25 = 2000 Pa"],
                result: "2000 Pa.",
              },
            },
            theoryHeading: "Áp suất và ứng dụng thực tiễn",
            theoryParagraphs: [
              "Áp suất đặc trưng cho mức độ tác dụng mạnh hay yếu của áp lực lên đơn vị diện tích mặt bị ép.",
            ],
            theoryBullets: [
              "Lưỡi dao càng mỏng (S nhỏ) thì áp suất càng lớn, dễ cắt vật.",
              "Vật nhúng trong nước chịu lực đẩy Archimedes hướng thẳng đứng từ dưới lên.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tính lực đẩy Archimedes",
              problemStatement: "Thả chìm hoàn toàn khối sắt thể tích 0,002 m³ vào nước (d = 10.000 N/m³). Tính F_A.",
              givenData: ["V = 0,002 m³", "d = 10.000 N/m³"],
              steps: [
                { stepNumber: 1, title: "Thay số vào công thức", expression: "F_A = 10.000 · 0,002 = 20 N", explanation: "Thể tích phần chất lỏng bị chiếm chỗ bằng thể tích vật." },
              ],
              finalAnswer: "F_A = 20 N.",
              commonMistake: "Quên đổi thể tích từ cm³ sang m³ (1 m³ = 1.000.000 cm³).",
            },
            flashcards: [{ front: "Đơn vị chuẩn của áp suất là gì?", back: "Pascal (Pa), với 1 Pa = 1 N/m²." }],
            quickCheck: {
              prompt: "Vì sao mũi đinh thường được làm nhọn?",
              options: [
                { id: "A", label: "A", text: "Để tăng diện tích tiếp xúc" },
                { id: "B", label: "B", text: "Để giảm diện tích bị ép, làm tăng áp suất" },
                { id: "C", label: "C", text: "Để giảm khối lượng đinh" },
                { id: "D", label: "D", text: "Để giảm lực đóng" },
              ],
              correctAnswer: "B",
              explanation: "Diện tích nhỏ giúp tạo áp suất rất lớn với cùng lực đóng.",
            },
            summaryTakeaways: ["Luôn quy đổi diện tích về m² và thể tích về m³ trước khi tính."],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Một vật có trọng lượng 600 N đặt trên sàn diện tích tiếp xúc 0,5 m². Tính áp suất tác dụng lên sàn (đơn vị Pa, chỉ nhập số).",
                correctAnswer: "1200",
                explanation: "p = 600 / 0,5 = 1200 Pa.",
                errorTag: "incorrect_formula",
              },
            ],
          },
        ],
      },
    ],
  },

  // 3. HÓA HỌC — THPT Lớp 10 (Kết nối tri thức)
  {
    curriculumId: "curr-hoa-10-kntt",
    code: "HOA10-KNTT",
    title: "Hóa học 10 · Kết nối tri thức với cuộc sống",
    subject: "Hóa học",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Cấu tạo nguyên tử, bảng tuần hoàn, liên kết hóa học và phản ứng oxi hóa – khử.",
    diagnosticTitle: "Chẩn đoán Hóa học 10 · Nguyên tử & Bảng tuần hoàn",
    diagnosticDescription: "Kiểm tra số hạt p, n, e, cấu hình electron và định luật tuần hoàn.",
    chapters: [
      {
        code: "HOA10-C1",
        title: "Chương I. Cấu tạo nguyên tử",
        summary: "Thành phần nguyên tử, nguyên tố hóa học và cấu hình electron.",
        lessons: [
          {
            slug: "hoa10-b2-nguyen-to-hoa-hoc",
            code: "HOA10-B02",
            title: "Bài 2. Nguyên tố hóa học và Số khối",
            summary: "Xác định số hiệu nguyên tử Z, số khối A và đồng vị bền.",
            objectives: [
              "Hiểu nguyên tố hóa học là tập hợp các nguyên tử có cùng số proton (Z).",
              "Tính được nguyên tử khối trung bình từ phần trăm các đồng vị.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "HOA10-ISO",
              name: "Số khối & Nguyên tử khối trung bình",
              latex: "A = Z + N;\\quad \\overline{A} = \\frac{a_1 A_1 + a_2 A_2}{100}",
              units: "amu (đvC)",
              description: "Trong nguyên tử trung hòa điện, số proton bằng số electron (p = e = Z).",
              variables: [
                { symbol: "Z", name: "Số hiệu nguyên tử (số proton)", unit: "Hạt" },
                { symbol: "N", name: "Số neutron", unit: "Hạt" },
                { symbol: "A", name: "Số khối", unit: "Số nguyên" },
              ],
              usageExample: {
                problem: "Clo có hai đồng vị ³⁵Cl (75,77%) và ³⁷Cl (24,23%). Tính nguyên tử khối trung bình.",
                solutionSteps: ["A_tb = (35·75,77 + 37·24,23) / 100 = 35,48"],
                result: "35,48 amu (thường lấy 35,5).",
              },
            },
            theoryHeading: "Hạt nhân, lớp vỏ electron và đồng vị",
            theoryParagraphs: [
              "Nguyên tử gồm hạt nhân mang điện dương (chứa proton mang điện +1 và neutron không mang điện) và lớp vỏ gồm các electron mang điện tích -1.",
              "Các nguyên tử có cùng số proton Z nhưng khác số neutron N được gọi là các đồng vị của cùng một nguyên tố hóa học.",
            ],
            theoryBullets: [
              "Điện tích hạt nhân = +Z.",
              "Ký hiệu nguyên tử: ^A_Z X.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Xác định số hạt p, n, e",
              problemStatement: "Cho ký hiệu nguyên tử Natri là ²³₁₁Na. Xác định số proton, neutron và electron.",
              givenData: ["Z = 11", "A = 23"],
              steps: [
                { stepNumber: 1, title: "Số proton và electron", expression: "p = e = Z = 11", explanation: "Nguyên tử trung hòa điện." },
                { stepNumber: 2, title: "Số neutron", expression: "N = A - Z = 23 - 11 = 12", explanation: "Lấy số khối trừ số hiệu nguyên tử." },
              ],
              finalAnswer: "11 proton, 11 electron, 12 neutron.",
              commonMistake: "Lấy nhầm số khối A làm số proton.",
            },
            flashcards: [
              { front: "Đồng vị giống và khác nhau ở hạt nào?", back: "Cùng số proton (Z), khác số neutron (N)." },
            ],
            quickCheck: {
              prompt: "Nguyên tử ¹⁶₈O có tổng số hạt cơ bản (p + n + e) bằng bao nhiêu?",
              options: [
                { id: "A", label: "A", text: "16" },
                { id: "B", label: "B", text: "24" },
                { id: "C", label: "C", text: "32" },
                { id: "D", label: "D", text: "8" },
              ],
              correctAnswer: "B",
              explanation: "p = 8, e = 8, n = 16 - 8 = 8 => Tổng = 24 hạt.",
            },
            summaryTakeaways: ["Z quyết định tên nguyên tố; N quyết định đồng vị."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "Cho nguyên tử ²⁷₁₃Al. Số neutron trong hạt nhân nguyên tử nhôm là:",
                options: [
                  { id: "A", label: "A", text: "13" },
                  { id: "B", label: "B", text: "14" },
                  { id: "C", label: "C", text: "27" },
                  { id: "D", label: "D", text: "40" },
                ],
                correctAnswer: "B",
                explanation: "N = A - Z = 27 - 13 = 14.",
                errorTag: "calculation_error",
              },
            ],
          },
          {
            slug: "hoa10-b12-lien-ket-hoa-hoc",
            code: "HOA10-B12",
            title: "Bài 12. Liên kết ion và Liên kết cộng hóa trị",
            summary: "Quy tắc octet và cơ chế hình thành liên kết hóa học bền vững.",
            objectives: [
              "Giải thích sự nhường – nhận electron tạo ion (NaCl) và góp chung electron (H₂, HCl).",
              "Phân biệt liên kết cộng hóa trị phân cực và không phân cực dựa vào độ âm điện.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "HOA10-BOND",
              name: "Hiệu độ âm điện Δχ",
              latex: "\\Delta\\chi = |\\chi_A - \\chi_B|",
              units: "Thang Pauling",
              description: "0 ≤ Δχ < 0,4: Cộng hóa trị không phân cực; 0,4 ≤ Δχ < 1,7: CHT phân cực; Δχ ≥ 1,7: Liên kết ion (tham khảo).",
              variables: [
                { symbol: "χ", name: "Độ âm điện nguyên tử", unit: "Không thứ nguyên" },
              ],
              usageExample: {
                problem: "Xét HCl với χ(H)=2,20 và χ(Cl)=3,16.",
                solutionSteps: ["Δχ = 3,16 - 2,20 = 0,96 ∈ [0,4; 1,7)."],
                result: "Liên kết cộng hóa trị có cực.",
              },
            },
            theoryHeading: "Quy tắc Octet và phân loại liên kết",
            theoryParagraphs: [
              "Trong quá trình hình thành liên kết, các nguyên tử có xu hướng đạt cấu hình bền vững của khí hiếm gần nhất (8 electron lớp ngoài cùng, riêng Heli là 2).",
            ],
            theoryBullets: [
              "Kim loại điển hình nhường electron tạo cation (+).",
              "Phi kim điển hình nhận electron tạo anion (-).",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Mô tả sự tạo thành NaCl",
              problemStatement: "Giải thích liên kết trong tinh thể muối ăn NaCl (Z_Na=11, Z_Cl=17).",
              givenData: ["Na: 1s²2s²2p⁶3s¹", "Cl: 1s²2s²2p⁶3s²3p⁵"],
              steps: [
                { stepNumber: 1, title: "Nhường – nhận electron", explanation: "Na nhường 1e tạo Na⁺; Cl nhận 1e tạo Cl⁻." },
                { stepNumber: 2, title: "Hút tĩnh điện", explanation: "Ion trái dấu Na⁺ và Cl⁻ hút nhau tạo liên kết ion." },
              ],
              finalAnswer: "Na⁺ + Cl⁻ -> NaCl (liên kết ion).",
              commonMistake: "Cho rằng NaCl góp chung electron như phân tử HCl.",
            },
            flashcards: [{ front: "Liên kết cộng hóa trị được hình thành như thế nào?", back: "Bằng một hay nhiều cặp electron dùng chung." }],
            quickCheck: {
              prompt: "Phân tử nào sau đây có liên kết cộng hóa trị không phân cực?",
              options: [
                { id: "A", label: "A", text: "NaCl" },
                { id: "B", label: "B", text: "HCl" },
                { id: "C", label: "C", text: "Cl₂" },
                { id: "D", label: "D", text: "K₂O" },
              ],
              correctAnswer: "C",
              explanation: "Hai nguyên tử Cl giống nhau nên Δχ = 0 -> liên kết cộng hóa trị không phân cực.",
            },
            summaryTakeaways: ["Δχ càng lớn thì liên kết càng phân cực; ≥ 1,7 thường là liên kết ion."],
            questions: [
              {
                questionType: "true_false",
                cognitiveLevel: "comprehension",
                difficulty: 1,
                prompt: "Đúng hay Sai: Cation mang điện tích âm vì nguyên tử đã nhận thêm electron.",
                correctAnswer: "false",
                explanation: "Cation mang điện tích DƯƠNG vì nguyên tử đã NHƯỜNG bớt electron.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // HÓA HỌC (KHTN) — THCS Lớp 9
  {
    curriculumId: "curr-hoa-9-kntt",
    code: "KHTN9-HOA-KNTT",
    title: "KHTN 9 (Phần Hóa học) · Kết nối tri thức",
    subject: "Hóa học",
    grade: 9,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Dãy hoạt động hóa học kim loại, phi kim và đại cương hóa học hữu cơ.",
    diagnosticTitle: "Chẩn đoán Hóa học 9 · Kim loại & Mol",
    diagnosticDescription: "Kiểm tra tính toán số mol và dãy hoạt động hóa học của kim loại.",
    chapters: [
      {
        code: "HOA9-C1",
        title: "Chương Kim loại & Dãy hoạt động hóa học",
        summary: "Phản ứng của kim loại với axit, dung dịch muối và tính toán theo phương trình.",
        lessons: [
          {
            slug: "hoa9-b1-day-hoat-dong-kim-loai",
            code: "HOA9-B01",
            title: "Bài 1. Tính chất chung & Dãy hoạt động hóa học của kim loại",
            summary: "Dự đoán phản ứng kim loại với HCl/H₂SO₄ loãng và muối dựa vào dãy hoạt động.",
            objectives: [
              "Thuộc thứ tự dãy hoạt động hóa học: K, Na, Ca, Mg, Al, Zn, Fe, Pb, (H), Cu, Ag, Au.",
              "Tính được lượng khí H₂ hoặc muối thu được sau phản ứng.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "HOA9-MOL",
              name: "Tính số mol theo khối lượng và thể tích khí (đkc 25°C, 1 bar)",
              latex: "n = \\frac{m}{M};\\quad V_{kh\\acute{i}} = n \\cdot 24{,}79\\text{ (l\\acute{i}t)}",
              units: "mol, gam, lít (đkc)",
              description: "Theo GDPT 2018, điều kiện chuẩn (25°C, 1 bar) 1 mol khí chiếm 24,79 lít.",
              variables: [
                { symbol: "n", name: "Số mol chất", unit: "mol" },
                { symbol: "M", name: "Khối lượng mol", unit: "g/mol" },
              ],
              usageExample: {
                problem: "Hòa tan 5,6 g Fe (M=56) vào HCl dư. Tính số mol H₂.",
                solutionSteps: ["n_Fe = 5,6 / 56 = 0,1 mol", "Fe + 2HCl -> FeCl₂ + H₂ => n_H₂ = 0,1 mol"],
                result: "0,1 mol H₂ (2,479 lít ở đkc).",
              },
            },
            theoryHeading: "Ý nghĩa dãy hoạt động hóa học",
            theoryParagraphs: [
              "Mức độ hoạt động hóa học giảm dần từ trái sang phải. Kim loại đứng trước H đẩy được H₂ ra khỏi dung dịch axit HCl, H₂SO₄ loãng.",
            ],
            theoryBullets: [
              "Kim loại đứng trước (trừ K, Na, Ca phản ứng với nước) đẩy được kim loại đứng sau ra khỏi dung dịch muối.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Nhận biết phản ứng với dung dịch axit",
              problemStatement: "Cho hỗn hợp bột gồm Cu và Zn vào dung dịch HCl dư. Chất nào tan và giải phóng khí?",
              givenData: ["Zn đứng trước H", "Cu đứng sau H"],
              steps: [
                { stepNumber: 1, title: "So sánh với H", explanation: "Zn hoạt động mạnh hơn H nên phản ứng: Zn + 2HCl -> ZnCl₂ + H₂↑." },
                { stepNumber: 2, title: "Xét Cu", explanation: "Cu đứng sau H nên không phản ứng với HCl loãng." },
              ],
              finalAnswer: "Chỉ Zn tan giải phóng H₂; Cu còn lại không tan.",
              commonMistake: "Viết nhầm Cu + 2HCl -> CuCl₂ + H₂.",
            },
            flashcards: [{ front: "1 mol khí ở đkc (25°C, 1 bar) theo GDPT 2018 bằng bao nhiêu lít?", back: "24,79 lít." }],
            quickCheck: {
              prompt: "Kim loại nào sau đây KHÔNG phản ứng được với dung dịch HCl loãng?",
              options: [
                { id: "A", label: "A", text: "Mg" },
                { id: "B", label: "B", text: "Fe" },
                { id: "C", label: "C", text: "Ag" },
                { id: "D", label: "D", text: "Zn" },
              ],
              correctAnswer: "C",
              explanation: "Bạc (Ag) đứng sau H trong dãy hoạt động hóa học.",
            },
            summaryTakeaways: ["Nhớ mốc (H) để xác định kim loại tác dụng với HCl/H₂SO₄ loãng."],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Tính số mol của 6,5 gam Zn (biết M_Zn = 65 g/mol). Nhập số thập phân.",
                correctAnswer: "0.1",
                acceptedAliases: ["0,1", "0.1 mol"],
                explanation: "n = m/M = 6,5 / 65 = 0,1 mol.",
                errorTag: "calculation_error",
              },
            ],
          },
        ],
      },
    ],
  },
];
