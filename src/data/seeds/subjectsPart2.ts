import type { SubjectCurriculumBlueprint } from "./curriculumBuilder";

export const SUBJECTS_PART_2_BLUEPRINTS: SubjectCurriculumBlueprint[] = [
  // 4. SINH HỌC — THPT Lớp 10 (Kết nối tri thức)
  {
    curriculumId: "curr-sinh-10-kntt",
    code: "SINH10-KNTT",
    title: "Sinh học 10 · Kết nối tri thức với cuộc sống",
    subject: "Sinh học",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Thành phần hóa học tế bào, cấu trúc tế bào nhân sơ/nhân thực, trao đổi chất và chu kì tế bào.",
    diagnosticTitle: "Chẩn đoán Sinh học 10 · Thành phần & Cấu trúc tế bào",
    diagnosticDescription: "Kiểm tra phân biệt các đại phân tử sinh học, bào quan và nguyên phân/giảm phân.",
    chapters: [
      {
        code: "SINH10-C2",
        title: "Chương II. Thành phần hóa học và Cấu trúc tế bào",
        summary: "Nước, cacbohiđrat, lipit, protein, axit nucleic và các bào quan tế bào.",
        lessons: [
          {
            slug: "sinh10-b4-nuoc-va-nguyen-to",
            code: "SINH10-B04",
            title: "Bài 4. Các nguyên tố hóa học và Nước",
            summary: "Vai trò nguyên tố đại lượng, vi lượng và tính phân cực của phân tử nước.",
            objectives: [
              "Phân biệt nguyên tố đại lượng (C, H, O, N, P, S...) và vi lượng (Fe, I, Cu...).",
              "Giải thích vai trò dung môi và điều hòa nhiệt của nước dựa vào liên kết hydrogen.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            theoryHeading: "Nguyên tố hóa học và cấu trúc phân cực của nước",
            theoryParagraphs: [
              "Khoảng 96% khối lượng cơ thể sống được cấu tạo từ 4 nguyên tố chính: C, H, O, N. Nguyên tố vi lượng chiếm tỉ lệ rất nhỏ (< 0,01% khối lượng khô) nhưng lại là thành phần thiết yếu của enzyme và hormone.",
              "Phân tử nước (H₂O) có tính phân cực: đầu O tích điện âm nhẹ, hai đầu H tích điện dương nhẹ, giúp các phân tử nước liên kết hydrogen với nhau và hòa tan tốt các chất phân cực.",
            ],
            theoryBullets: [
              "Thiếu sắt (Fe) gây thiếu máu vì Fe nằm trong nhân Hem của hemoglobin.",
              "Thiếu Iot (I) gây bướu cổ do ảnh hưởng tổng hợp hormone tuyến giáp thyroxin.",
            ],
            comparisonTable: {
              title: "So sánh nhóm nguyên tố đại lượng và vi lượng",
              headers: ["Tiêu chí", "Nguyên tố đại lượng", "Nguyên tố vi lượng"],
              rows: [
                ["Tỉ lệ trong cơ thể", "> 0,01% khối lượng chất khô", "≤ 0,01% khối lượng chất khô"],
                ["Đại diện tiêu biểu", "C, H, O, N, Ca, P, K, S, Mg", "Fe, I, Zn, Cu, Mn, Mo"],
                ["Vai trò chính", "Cấu tạo đại phân tử & cấu trúc tế bào", "Hoạt hóa enzyme, tổng hợp vitamin/hormone"],
              ],
            },
            workedExample: {
              problemTitle: "Ví dụ: Giải thích hiện tượng sinh học của nước",
              problemStatement: "Tại sao khi đổ mồ hôi, cơ thể người có thể hạ nhiệt hiệu quả trong ngày nắng nóng?",
              givenData: ["Nước có nhiệt dung riêng cao", "Liên kết hydrogen giữa các phân tử nước"],
              steps: [
                { stepNumber: 1, title: "Phân tích năng lượng bay hơi", explanation: "Để phá vỡ mạng liên kết hydrogen giúp nước bay hơi, mồ hôi hấp thụ lượng nhiệt lớn từ da." },
                { stepNumber: 2, title: "Kết quả sinh lý", explanation: "Nhiệt lượng được mang đi giúp ổn định thân nhiệt cơ thể." },
              ],
              finalAnswer: "Nhờ mạng liên kết hydrogen tạo nhiệt bay hơi lớn của nước.",
              commonMistake: "Cho rằng nước giải nhiệt chỉ vì nhiệt độ mồ hôi lạnh hơn da.",
            },
            flashcards: [
              { front: "Nguyên tố nào là khung xương sống của mọi hợp chất hữu cơ?", back: "Carbon (C) nhờ khả năng tạo 4 liên kết cộng hóa trị." },
            ],
            quickCheck: {
              prompt: "Nguyên tố nào sau đây thuộc nhóm nguyên tố vi lượng ở người?",
              options: [
                { id: "A", label: "A", text: "Carbon (C)" },
                { id: "B", label: "B", text: "Nitrogen (N)" },
                { id: "C", label: "C", text: "Sắt (Fe)" },
                { id: "D", label: "D", text: "Calcium (Ca)" },
              ],
              correctAnswer: "C",
              explanation: "Fe chiếm tỉ lệ dưới 0,01% khối lượng khô, tham gia cấu tạo hemoglobin.",
            },
            summaryTakeaways: ["Nước phân cực tạo liên kết H giúp hòa tan, vận chuyển và điều hòa nhiệt."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "Tính chất nào giúp nước trở thành dung môi tốt cho các ion và phân tử phân cực?",
                options: [
                  { id: "A", label: "A", text: "Phân tử nước có tính phân cực với hai đầu tích điện trái dấu" },
                  { id: "B", label: "B", text: "Nước là hợp chất hữu cơ nhẹ" },
                  { id: "C", label: "C", text: "Nước không chứa liên kết cộng hóa trị" },
                  { id: "D", label: "D", text: "Nước có khối lượng phân tử lớn" },
                ],
                correctAnswer: "A",
                explanation: "Đầu âm (O) và đầu dương (H) bao quanh tách các ion và chất phân cực.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
          {
            slug: "sinh10-b9-te-bao-nhan-thuc",
            code: "SINH10-B09",
            title: "Bài 9. Tế bào nhân sơ và Tế bào nhân thực",
            summary: "So sánh nhân hoàn chỉnh, hệ thống nội màng và chức năng các bào quan.",
            objectives: [
              "Phân biệt tế bào nhân sơ (vi khuẩn) và tế bào nhân thực (động vật, thực vật, nấm).",
              "Nêu chức năng của ti thể, lục lạp, ribosome và bộ máy Golgi.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            theoryHeading: "Cấu trúc các bào quan thiết yếu",
            theoryParagraphs: [
              "Tế bào nhân sơ có kích thước nhỏ, chưa có màng nhân và chưa có các bào quan có màng bao bọc (chỉ có ribosome 70S).",
              "Tế bào nhân thực có nhân hoàn chỉnh với màng nhân kép và nhiều bào quan chuyên hóa như ti thể (nhà máy tạo ATP), lục lạp (quang hợp ở thực vật), lưới nội chất và bộ máy Golgi.",
            ],
            theoryBullets: [
              "Ribosome: nơi tổng hợp protein.",
              "Ti thể: hô hấp tế bào, tổng hợp ATP.",
              "Bộ máy Golgi: đóng gói và phân phối sản phẩm tiết.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Dự đoán bào quan phát triển mạnh theo chức năng",
              problemStatement: "Tế bào cơ tim hoạt động co bóp liên tục suốt đời sẽ chứa rất nhiều bào quan nào?",
              givenData: ["Cơ tim cần rất nhiều năng lượng ATP"],
              steps: [
                { stepNumber: 1, title: "Xác định bào quan tạo năng lượng", explanation: "Ti thể thực hiện hô hấp hiếu khí tạo phần lớn ATP cho tế bào." },
              ],
              finalAnswer: "Ti thể.",
              commonMistake: "Nhầm sang lục lạp hoặc lysosome.",
            },
            flashcards: [
              { front: "Bào quan nào có ở cả tế bào nhân sơ và nhân thực?", back: "Ribosome." },
            ],
            quickCheck: {
              prompt: "Bào quan thực hiện chức năng tổng hợp protein cho tế bào là:",
              options: [
                { id: "A", label: "A", text: "Ribosome" },
                { id: "B", label: "B", text: "Không bào" },
                { id: "C", label: "C", text: "Trung thể" },
                { id: "D", label: "D", text: "Peroxisome" },
              ],
              correctAnswer: "A",
              explanation: "Ribosome dịch mã mRNA để tổng hợp chuỗi polypeptide (protein).",
            },
            summaryTakeaways: ["Ti thể = ATP; Ribosome = Protein; Lục lạp = Quang hợp."],
            questions: [
              {
                questionType: "true_false",
                cognitiveLevel: "recognition",
                difficulty: 1,
                prompt: "Đúng hay Sai: Tế bào vi khuẩn (nhân sơ) có hệ thống lưới nội chất và bộ máy Golgi hoàn chỉnh.",
                correctAnswer: "false",
                explanation: "Tế bào nhân sơ không có bào quan có màng bao bọc như lưới nội chất hay Golgi.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // SINH HỌC (KHTN) — THCS Lớp 9
  {
    curriculumId: "curr-sinh-9-kntt",
    code: "KHTN9-SINH-KNTT",
    title: "KHTN 9 (Phần Sinh học) · Kết nối tri thức",
    subject: "Sinh học",
    grade: 9,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Di truyền học Mendel, DNA, RNA và cơ chế phiên mã – dịch mã.",
    diagnosticTitle: "Chẩn đoán Sinh học 9 · Di truyền Mendel & DNA",
    diagnosticDescription: "Kiểm tra quy luật phân li của Mendel và nguyên tắc bổ sung của DNA.",
    chapters: [
      {
        code: "SINH9-C1",
        title: "Chương Di truyền học và Phân tử DNA",
        summary: "Nguyên tắc bổ sung A-T, G-C và phép lai một cặp tính trạng.",
        lessons: [
          {
            slug: "sinh9-b1-dna-va-mendel",
            code: "SINH9-B01",
            title: "Bài 1. Cấu trúc DNA và Quy luật phân li Mendel",
            summary: "Tính số nucleotide theo nguyên tắc bổ sung và dự đoán tỉ lệ kiểu hình F2.",
            objectives: [
              "Vận dụng nguyên tắc bổ sung: A = T, G = C trên mạch kép DNA.",
              "Xác định tỉ lệ kiểu gen 1:2:1 và kiểu hình 3:1 trong phép lai Aa × Aa.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "SINH9-DNA",
              name: "Nguyên tắc bổ sung DNA mạch kép",
              latex: "N = 2A + 2G;\\quad A = T,\\; G = C;\\quad L = \\frac{N}{2} \\cdot 3{,}4\\text{ (\\AA)}",
              units: "nucleotide, Ångström",
              description: "Hai mạch đơn DNA liên kết theo nguyên tắc bổ sung A-T (2 lk H) và G-C (3 lk H).",
              variables: [
                { symbol: "N", name: "Tổng số nucleotide", unit: "nu" },
                { symbol: "L", name: "Chiều dài phân tử DNA", unit: "Å" },
              ],
              usageExample: {
                problem: "Một đoạn DNA có 2400 nu, trong đó A = 600. Tính số nu loại G.",
                solutionSteps: ["A + G = N/2 = 1200", "G = 1200 - 600 = 600"],
                result: "G = C = 600 nu.",
              },
            },
            theoryHeading: "Cấu trúc xoắn kép DNA",
            theoryParagraphs: [
              "DNA là đại phân tử sinh học mang thông tin di truyền, gồm 2 mạch xoắn kép song song ngược chiều.",
            ],
            theoryBullets: [
              "Trong DNA có 4 loại nu: A, T, G, C (ở RNA thay T bằng U).",
              "Phép lai Aa × Aa (trội hoàn toàn) cho tỉ lệ kiểu hình 3 trội : 1 lặn.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tính số liên kết hydrogen của gen",
              problemStatement: "Một gen có A = 400 và G = 500. Tính tổng số liên kết hydrogen.",
              givenData: ["A = 400", "G = 500"],
              steps: [
                { stepNumber: 1, title: "Áp dụng công thức H = 2A + 3G", expression: "H = 2·400 + 3·500 = 800 + 1500 = 2300", explanation: "A-T có 2 liên kết, G-C có 3 liên kết." },
              ],
              finalAnswer: "2300 liên kết hydrogen.",
              commonMistake: "Nhầm số liên kết của A-T thành 3.",
            },
            flashcards: [{ front: "Bốn loại đơn phân của DNA là gì?", back: "A (Adenine), T (Thymine), G (Guanine), C (Cytosine)." }],
            quickCheck: {
              prompt: "Theo nguyên tắc bổ sung trên phân tử DNA mạch kép, cặp nucleotide nào liên kết với nhau?",
              options: [
                { id: "A", label: "A", text: "A với G, T với C" },
                { id: "B", label: "B", text: "A với T, G với C" },
                { id: "C", label: "C", text: "A với U, G với C" },
                { id: "D", label: "D", text: "A với C, T với G" },
              ],
              correctAnswer: "B",
              explanation: "Trên DNA mạch kép: A liên kết với T; G liên kết với C.",
            },
            summaryTakeaways: ["Luôn nhớ A + G = 50% tổng số nu của DNA mạch kép."],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Một phân tử DNA mạch kép có A = 30% tổng số nu. Hỏi G chiếm bao nhiêu phần trăm? (Nhập số nguyên).",
                correctAnswer: "20",
                acceptedAliases: ["20%"],
                explanation: "%A + %G = 50% => %G = 50% - 30% = 20%.",
                errorTag: "calculation_error",
              },
            ],
          },
        ],
      },
    ],
  },

  // 5. TIN HỌC — THPT Lớp 10 (Kết nối tri thức)
  {
    curriculumId: "curr-tin-10-kntt",
    code: "TIN10-KNTT",
    title: "Tin học 10 · Kết nối tri thức với cuộc sống",
    subject: "Tin học",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Biểu diễn thông tin hệ nhị phân, mạng máy tính và lập trình Python cơ bản.",
    diagnosticTitle: "Chẩn đoán Tin học 10 · Biểu diễn dữ liệu & Python",
    diagnosticDescription: "Kiểm tra quy đổi nhị phân – thập phân, đơn vị lưu trữ và cấu trúc rẽ nhánh/lặp Python.",
    chapters: [
      {
        code: "TIN10-C1",
        title: "Chương I. Biểu diễn thông tin và Hệ nhị phân",
        summary: "Bit, byte, mã hóa dữ liệu và quy đổi hệ cơ số 2 – 10.",
        lessons: [
          {
            slug: "tin10-b1-thong-tin-nhi-phan",
            code: "TIN10-B01",
            title: "Bài 1. Thông tin, Dữ liệu và Biểu diễn nhị phân",
            summary: "Hiểu bit, byte và cách chuyển đổi giữa hệ nhị phân và thập phân.",
            objectives: [
              "Phân biệt dữ liệu (data) và thông tin (information).",
              "Chuyển đổi số nguyên dương từ hệ 10 sang hệ 2 và ngược lại.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            formula: {
              code: "TIN10-BIN",
              name: "Đổi đơn vị bộ nhớ & Giá trị số nhị phân",
              latex: "1\\text{ Byte} = 8\\text{ bit};\\quad 1\\text{ KB} = 1024\\text{ B}",
              units: "bit, Byte, KB, MB, GB",
              description: "Máy tính biểu diễn mọi dữ liệu bằng dãy bit gồm các chữ số 0 và 1.",
              variables: [
                { symbol: "bit", name: "Đơn vị nhỏ nhất (0 hoặc 1)", unit: "bit" },
                { symbol: "Byte", name: "Nhóm 8 bit", unit: "B" },
              ],
              usageExample: {
                problem: "Đổi số 13 (hệ 10) sang hệ nhị phân.",
                solutionSteps: ["13 = 8 + 4 + 0 + 1 = 1·2³ + 1·2² + 0·2¹ + 1·2⁰"],
                result: "1101₂.",
              },
            },
            theoryHeading: "Tại sao máy tính dùng hệ nhị phân?",
            theoryParagraphs: [
              "Thông tin là ý nghĩa rút ra từ dữ liệu; dữ liệu là thông tin đã được đưa vào máy tính dưới dạng số hóa.",
              "Hệ nhị phân chỉ dùng 2 trạng thái 0 và 1 tương ứng với hai mức điện áp (tắt/bật) của linh kiện bán dẫn, giúp lưu trữ và xử lý ổn định, ít nhiễu.",
            ],
            theoryBullets: [
              "Mỗi bit biểu diễn 2 trạng thái; 1 Byte (8 bit) biểu diễn được 2⁸ = 256 giá trị (0..255).",
              "Quy đổi từ hệ 10 sang hệ 2 bằng cách chia liên tiếp cho 2 và lấy số dư ngược từ dưới lên.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Chuyển 10110₂ sang hệ thập phân",
              problemStatement: "Tính giá trị thập phân của dãy bit 10110₂.",
              givenData: ["Các vị trí lũy thừa từ phải sang: 2⁰, 2¹, 2², 2³, 2⁴"],
              steps: [
                { stepNumber: 1, title: "Khai triển theo cơ số 2", expression: "1·2⁴ + 0·2³ + 1·2² + 1·2¹ + 0·2⁰", explanation: "Nhân từng bit với 2^vị_trí." },
                { stepNumber: 2, title: "Cộng kết quả", expression: "16 + 0 + 4 + 2 + 0 = 22", explanation: "Tính tổng các hạng tử khác 0." },
              ],
              finalAnswer: "10110₂ = 22₁₀.",
              commonMistake: "Đánh chỉ số mũ từ trái sang phải thay vì từ 0 ở ngoài cùng bên phải.",
            },
            flashcards: [
              { front: "1 Byte gồm bao nhiêu bit?", back: "8 bit." },
              { front: "Giá trị thập phân của 1111₂ là bao nhiêu?", back: "8 + 4 + 2 + 1 = 15." },
            ],
            quickCheck: {
              prompt: "Số 19 trong hệ thập phân được biểu diễn ở hệ nhị phân là:",
              options: [
                { id: "A", label: "A", text: "10011" },
                { id: "B", label: "B", text: "10101" },
                { id: "C", label: "C", text: "11001" },
                { id: "D", label: "D", text: "10010" },
              ],
              correctAnswer: "A",
              explanation: "19 = 16 + 2 + 1 = 1·2⁴ + 0·2³ + 0·2² + 1·2¹ + 1·2⁰ = 10011₂.",
            },
            summaryTakeaways: ["1 Byte = 8 bit; đếm lũy thừa 2⁰ từ phải sang trái."],
            questions: [
              {
                questionType: "short_answer",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Chuyển số nhị phân 1101 sang hệ thập phân (chỉ nhập số).",
                correctAnswer: "13",
                explanation: "8 + 4 + 0 + 1 = 13.",
                errorTag: "calculation_error",
              },
            ],
          },
          {
            slug: "tin10-b18-python-co-ban",
            code: "TIN10-B18",
            title: "Bài 18. Câu lệnh rẽ nhánh và vòng lặp trong Python",
            summary: "Viết chương trình với if/elif/else, vòng lặp for i in range() và while.",
            objectives: [
              "Hiểu quy tắc thụt lề (indentation) bắt buộc trong Python.",
              "Phân tích được kết quả chạy của vòng lặp for range(a, b).",
            ],
            estimatedMinutes: 30,
            difficultyLevel: 2,
            theoryHeading: "Điều khiển luồng trong Python",
            theoryParagraphs: [
              "Python sử dụng dấu hai chấm (:) và thụt lề 4 khoảng trắng để xác định khối lệnh thuộc if, for hay while.",
              "Hàm range(start, stop) sinh ra các số nguyên từ start đến stop - 1 (không bao gồm stop).",
            ],
            theoryBullets: [
              "for i in range(1, 5): lặp với i = 1, 2, 3, 4.",
              "So sánh bằng dùng ==, gán giá trị dùng =.",
            ],
            workedExample: {
              problemTitle: "Ví dụ: Tính tổng các số chẵn từ 2 đến 8",
              problemStatement: "Theo dõi giá trị biến s sau đoạn mã: s = 0; for i in range(2, 9, 2): s += i",
              givenData: ["start = 2", "stop = 9 (dừng trước 9)", "step = 2"],
              steps: [
                { stepNumber: 1, title: "Liệt kê giá trị i", expression: "i ∈ {2, 4, 6, 8}", explanation: "Bước nhảy là 2, dừng trước 9." },
                { stepNumber: 2, title: "Cộng dồn s", expression: "s = 2 + 4 + 6 + 8 = 20", explanation: "Cộng lần lượt vào s." },
              ],
              finalAnswer: "s = 20.",
              commonMistake: "Tưởng range(2, 9, 2) không lấy số 8 hoặc lấy cả số 9.",
            },
            flashcards: [{ front: "range(5) sinh ra những số nào?", back: "0, 1, 2, 3, 4." }],
            quickCheck: {
              prompt: "Kết quả in ra của lệnh print(len(list(range(1, 6)))) trong Python là:",
              options: [
                { id: "A", label: "A", text: "4" },
                { id: "B", label: "B", text: "5" },
                { id: "C", label: "C", text: "6" },
                { id: "D", label: "D", text: "1" },
              ],
              correctAnswer: "B",
              explanation: "range(1, 6) gồm [1, 2, 3, 4, 5], có 5 phần tử.",
            },
            summaryTakeaways: ["range(a, b) chạy từ a đến b - 1."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Sau khi chạy đoạn lệnh Python: `x = 10; y = 3; print(x // y)`, kết quả là:",
                options: [
                  { id: "A", label: "A", text: "3.33" },
                  { id: "B", label: "B", text: "3" },
                  { id: "C", label: "C", text: "1" },
                  { id: "D", label: "D", text: "30" },
                ],
                correctAnswer: "B",
                explanation: "Toán tử `//` là phép chia lấy phần nguyên (10 // 3 = 3).",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // TIN HỌC — THCS Lớp 8
  {
    curriculumId: "curr-tin-8-kntt",
    code: "TIN8-KNTT",
    title: "Tin học 8 · Kết nối tri thức với cuộc sống",
    subject: "Tin học",
    grade: 8,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Bảng tính nâng cao, thuật toán sắp xếp/tìm kiếm và lập trình trực quan.",
    diagnosticTitle: "Chẩn đoán Tin học 8 · Bảng tính & Thuật toán",
    diagnosticDescription: "Kiểm tra địa chỉ tuyệt đối trong bảng tính và tư duy thuật toán.",
    chapters: [
      {
        code: "TIN8-C1",
        title: "Chương Bảng tính & Thuật toán cơ bản",
        summary: "Địa chỉ tương đối/tuyệt đối và thuật toán tìm kiếm tuần tự.",
        lessons: [
          {
            slug: "tin8-b1-bang-tinh-dia-chi",
            code: "TIN8-B01",
            title: "Bài 1. Địa chỉ tương đối, tuyệt đối và Sắp xếp dữ liệu",
            summary: "Sử dụng dấu $ để cố định dòng/cột khi sao chép công thức bảng tính.",
            objectives: [
              "Phân biệt địa chỉ tương đối (A1), tuyệt đối ($A$1) và hỗn hợp ($A1, A$1).",
            ],
            estimatedMinutes: 20,
            difficultyLevel: 2,
            theoryHeading: "Địa chỉ ô trong phần mềm bảng tính",
            theoryParagraphs: [
              "Khi sao chép công thức chứa địa chỉ tương đối (ví dụ B2), địa chỉ tự động dịch chuyển theo vị trí mới. Khi thêm dấu $ trước tên cột và số hàng ($B$2), địa chỉ được giữ cố định.",
            ],
            theoryBullets: ["Nhấn F4 trên bàn phím (hoặc gõ $) để chuyển nhanh sang địa chỉ tuyệt đối."],
            workedExample: {
              problemTitle: "Ví dụ: Sao chép công thức tính thuế",
              problemStatement: "Ô C2 có công thức =B2*$E$1. Nếu sao chép xuống ô C3 thì công thức thành gì?",
              givenData: ["B2 là tương đối", "$E$1 là tuyệt đối"],
              steps: [
                { stepNumber: 1, title: "Dịch chuyển dòng thêm 1", explanation: "B2 đổi thành B3; $E$1 giữ nguyên vì có dấu $." },
              ],
              finalAnswer: "=B3*$E$1.",
              commonMistake: "Để công thức thành =B3*E2 khiến sai ô tỉ lệ cố định.",
            },
            flashcards: [{ front: "Ký hiệu nào cố định cả cột và hàng trong Excel/Calc?", back: "Dấu $ trước cả chữ cái cột và số hàng, ví dụ $A$1." }],
            quickCheck: {
              prompt: "Địa chỉ nào sau đây là địa chỉ tuyệt đối?",
              options: [
                { id: "A", label: "A", text: "C5" },
                { id: "B", label: "B", text: "$C5" },
                { id: "C", label: "C", text: "C$5" },
                { id: "D", label: "D", text: "$C$5" },
              ],
              correctAnswer: "D",
              explanation: "$C$5 cố định cả cột C và hàng 5.",
            },
            summaryTakeaways: ["Dùng $A$1 khi nhiều ô cùng nhân/chia với một ô tham số cố định."],
            questions: [
              {
                questionType: "true_false",
                cognitiveLevel: "recognition",
                difficulty: 1,
                prompt: "Đúng hay Sai: Khi sao chép công thức, địa chỉ $B$4 sẽ tự động đổi thành $B$5 nếu kéo xuống 1 dòng.",
                correctAnswer: "false",
                explanation: "Địa chỉ tuyệt đối $B$4 luôn giữ nguyên khi sao chép.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // 6. TIẾNG ANH — THPT Lớp 10 (Global Success - Kết nối tri thức)
  {
    curriculumId: "curr-anh-10-gs",
    code: "ANH10-GS",
    title: "Tiếng Anh 10 · Global Success (Kết nối tri thức)",
    subject: "Tiếng Anh",
    grade: 10,
    educationLevel: "high_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Ngữ pháp trọng tâm: Present Simple vs Present Continuous, Future with Will/Be going to, Passive Voice.",
    diagnosticTitle: "Chẩn đoán Tiếng Anh 10 · Tenses & Passive Voice",
    diagnosticDescription: "Kiểm tra phân biệt thì hiện tại đơn/tiếp diễn, tương lai và câu bị động.",
    chapters: [
      {
        code: "ANH10-U1",
        title: "Unit 1. Family Life",
        summary: "Từ vựng việc nhà (household chores) & Present Simple vs Present Continuous.",
        lessons: [
          {
            slug: "anh10-u1-present-tenses",
            code: "ANH10-U01",
            title: "Unit 1. Household Chores & Present Tenses",
            summary: "Phân biệt thói quen hàng ngày (Present Simple) và hành động đang diễn ra (Present Continuous).",
            objectives: [
              "Sử dụng đúng cụm từ việc nhà: do the laundry, do the washing-up, take out the rubbish.",
              "Chia đúng động từ ở thì Hiện tại đơn và Hiện tại tiếp diễn, chú ý stative verbs.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            theoryHeading: "Present Simple vs. Present Continuous",
            theoryParagraphs: [
              "Thì Hiện tại đơn (Present Simple) diễn tả thói quen, lịch trình cố định hoặc sự thật hiển nhiên (dấu hiệu: usually, every day, often).",
              "Thì Hiện tại tiếp diễn (Present Continuous: am/is/are + V-ing) diễn tả hành động đang xảy ra ngay tại thời điểm nói hoặc kế hoạch tạm thời (dấu hiệu: now, at the moment, Look!).",
            ],
            theoryBullets: [
              "Động từ trạng thái (stative verbs) như know, believe, love, want thường không chia tiếp diễn.",
              "Collocations hay gặp: do the heavy lifting, split the chores equally, breadwinner.",
            ],
            comparisonTable: {
              title: "Phân biệt Present Simple và Present Continuous",
              headers: ["Khía cạnh", "Present Simple", "Present Continuous"],
              rows: [
                ["Công thức", "V(s/es) / do-does not + V", "am/is/are + V-ing"],
                ["Cách dùng", "Thói quen, sự thật hiển nhiên", "Đang diễn ra lúc nói, tạm thời"],
                ["Từ nhận biết", "always, usually, twice a week", "now, right now, at present"],
              ],
            },
            workedExample: {
              problemTitle: "Example: Choosing the right present tense",
              problemStatement: "Complete: 'Lan usually ____ (do) the cooking, but today her brother ____ (prepare) dinner.'",
              givenData: ["Clause 1: 'usually' -> routine", "Clause 2: 'today' -> temporary action"],
              steps: [
                { stepNumber: 1, title: "Clause 1 (Lan - singular)", explanation: "Thói quen lặp lại => Present Simple: does." },
                { stepNumber: 2, title: "Clause 2 (today exception)", explanation: "Hành động tạm thời hôm nay => Present Continuous: is preparing." },
              ],
              finalAnswer: "does / is preparing.",
              commonMistake: "Quên thêm -es sau 'Lan' hoặc dùng 'prepares' cho vế 'today'.",
            },
            flashcards: [
              { front: "Nghĩa của 'breadwinner' là gì?", back: "Người trụ cột kiếm tiền nuôi gia đình." },
              { front: "'do the washing-up' nghĩa là gì?", back: "Rửa bát đĩa." },
            ],
            quickCheck: {
              prompt: "Choose the correct option: 'My mother ____ the laundry every weekend, so she is free tonight.'",
              options: [
                { id: "A", label: "A", text: "is doing" },
                { id: "B", label: "B", text: "does" },
                { id: "C", label: "C", text: "do" },
                { id: "D", label: "D", text: "doing" },
              ],
              correctAnswer: "B",
              explanation: "'every weekend' chỉ thói quen định kỳ; chủ ngữ 'My mother' số ít -> does.",
            },
            summaryTakeaways: ["Chú ý dấu hiệu thời gian (usually vs now/today) và chủ ngữ số ít."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "application",
                difficulty: 2,
                prompt: "Look! The children ____ the rubbish out to help their parents.",
                options: [
                  { id: "A", label: "A", text: "take" },
                  { id: "B", label: "B", text: "takes" },
                  { id: "C", label: "C", text: "are taking" },
                  { id: "D", label: "D", text: "took" },
                ],
                correctAnswer: "C",
                explanation: "'Look!' báo hiệu hành động đang diễn ra ngay lúc nói -> are taking.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
          {
            slug: "anh10-u2-future-passive",
            code: "ANH10-U02",
            title: "Unit 2. Humans & Environment · Will / Be going to & Passive",
            summary: "Phân biệt quyết định tức thời (will) với dự định có kế hoạch (be going to) và câu bị động.",
            objectives: [
              "Phân biệt will (dự đoán không căn cứ, quyết định lúc nói) và be going to (kế hoạch sẵn).",
              "Chuyển câu chủ động sang bị động chuẩn cấu trúc be + V3/ed.",
            ],
            estimatedMinutes: 25,
            difficultyLevel: 2,
            theoryHeading: "Will vs. Be going to và Passive Voice",
            theoryParagraphs: [
              "Dùng 'will + V' cho quyết định nảy ra ngay tại thời điểm nói, lời hứa, hoặc dự đoán chủ quan.",
              "Dùng 'am/is/are + going to + V' cho dự định đã lên kế hoạch từ trước hoặc dự đoán có bằng chứng rõ ràng ở hiện tại.",
            ],
            theoryBullets: [
              "Câu bị động (Passive Voice): S + be (chia theo thì) + V3/ed (+ by O).",
              "Ví dụ môi trường: 'Green energy is used to reduce carbon footprint.'",
            ],
            workedExample: {
              problemTitle: "Example: Active to Passive transformation",
              problemStatement: "Rewrite in Passive Voice: 'Students plant trees around the school every spring.'",
              givenData: ["Subject: Students", "Verb: plant (Present Simple)", "Object: trees"],
              steps: [
                { stepNumber: 1, title: "Đưa tân ngữ lên làm chủ ngữ", explanation: "'Trees' là số nhiều." },
                { stepNumber: 2, title: "Chia động từ bị động thì Hiện tại đơn", expression: "are + planted", explanation: "be -> are; V3/ed -> planted." },
              ],
              finalAnswer: "Trees are planted around the school by students every spring.",
              commonMistake: "Dùng sai trợ động từ số ít 'is planted' cho chủ ngữ số nhiều 'trees'.",
            },
            flashcards: [{ front: "Cấu trúc chung của câu bị động là gì?", back: "be + V3/ed (quá khứ phân từ)." }],
            quickCheck: {
              prompt: "Choose the correct passive form: 'Plastic waste ____ recycled in many green schools.'",
              options: [
                { id: "A", label: "A", text: "is" },
                { id: "B", label: "B", text: "are" },
                { id: "C", label: "C", text: "were" },
                { id: "D", label: "D", text: "has" },
              ],
              correctAnswer: "A",
              explanation: "'Plastic waste' là danh từ không đếm được -> động từ số ít 'is'.",
            },
            summaryTakeaways: ["Be going to = có kế hoạch/bằng chứng; Will = quyết định tức thời."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "A: 'The phone is ringing.' — B: 'I ____ answer it.'",
                options: [
                  { id: "A", label: "A", text: "am going to" },
                  { id: "B", label: "B", text: "will" },
                  { id: "C", label: "C", text: "am" },
                  { id: "D", label: "D", text: "was" },
                ],
                correctAnswer: "B",
                explanation: "Quyết định tức thời ngay khi chuông reo dùng 'will'.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },

  // TIẾNG ANH — THCS Lớp 9 (Global Success)
  {
    curriculumId: "curr-anh-9-gs",
    code: "ANH9-GS",
    title: "Tiếng Anh 9 · Global Success (Kết nối tri thức)",
    subject: "Tiếng Anh",
    grade: 9,
    educationLevel: "middle_school",
    textbookSeries: "Kết nối tri thức với cuộc sống",
    description: "Câu điều kiện loại 1 với modal verbs, từ để hỏi + to-infinitive và cụm động từ.",
    diagnosticTitle: "Chẩn đoán Tiếng Anh 9 · Grammar Essentials",
    diagnosticDescription: "Kiểm tra Question words + to-infinitive và First Conditional.",
    chapters: [
      {
        code: "ANH9-U1",
        title: "Unit 1. Local Community",
        summary: "Question words before to-infinitives & Phrasal verbs.",
        lessons: [
          {
            slug: "anh9-u1-question-words-phrasal",
            code: "ANH9-U01",
            title: "Unit 1. Question words + to-V & Phrasal Verbs",
            summary: "Cách dùng what/where/how + to-infinitive và các cụm động từ phổ biến.",
            objectives: [
              "Viết câu đúng với cấu trúc ask/wonder/know + wh-word + to V.",
              "Nhớ nghĩa cụm động từ: pass down, cut down on, look around, find out.",
            ],
            estimatedMinutes: 20,
            difficultyLevel: 2,
            theoryHeading: "Wh-word + to-infinitive và Phrasal Verbs",
            theoryParagraphs: [
              "Sau các động từ như know, tell, ask, wonder, decide, ta dùng từ để hỏi (what, where, how, when, who) + to V (không dùng why + to V).",
            ],
            theoryBullets: [
              "pass down: truyền lại (nghề truyền thống).",
              "cut down on: cắt giảm (nhựa, đường...).",
              "find out: tìm hiểu, phát hiện ra.",
            ],
            workedExample: {
              problemTitle: "Example: Using phrasal verbs in context",
              problemStatement: "Choose: 'Artisans ____ traditional pottery skills from generation to generation.'",
              givenData: ["traditional skills -> truyền lại qua các thế hệ"],
              steps: [
                { stepNumber: 1, title: "Xét nghĩa cụm động từ", explanation: "'pass down' mang nghĩa truyền lại cho thế hệ sau." },
              ],
              finalAnswer: "pass down.",
              commonMistake: "Nhầm với 'look down' (coi thường) hoặc 'turn down' (từ chối).",
            },
            flashcards: [{ front: "'cut down on' nghĩa là gì?", back: "Cắt giảm lượng tiêu thụ một thứ gì đó." }],
            quickCheck: {
              prompt: "I don't know ____ to ask for help with this craft project.",
              options: [
                { id: "A", label: "A", text: "why" },
                { id: "B", label: "B", text: "who" },
                { id: "C", label: "C", text: "which of" },
                { id: "D", label: "D", text: "that" },
              ],
              correctAnswer: "B",
              explanation: "Dùng 'who to ask' (hỏi ai); cấu trúc không dùng 'why + to V'.",
            },
            summaryTakeaways: ["Không dùng 'why + to-V'; học phrasal verb theo ngữ cảnh."],
            questions: [
              {
                questionType: "multiple_choice",
                cognitiveLevel: "comprehension",
                difficulty: 2,
                prompt: "Our family decided to ____ on single-use plastic bags.",
                options: [
                  { id: "A", label: "A", text: "cut down" },
                  { id: "B", label: "B", text: "pass down" },
                  { id: "C", label: "C", text: "get on" },
                  { id: "D", label: "D", text: "look up" },
                ],
                correctAnswer: "A",
                explanation: "'cut down on' = cắt giảm.",
                errorTag: "conceptual_misunderstanding",
              },
            ],
          },
        ],
      },
    ],
  },
];
