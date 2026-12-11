# STUDYHUB 2.0 — LỘ TRÌNH PHÁT TRIỂN HẬU CUỘC THI (POST-COMPETITION ROADMAP)
## Từ Bản Demo Khối 10 Khởi Nghiệp Đến Nền Tảng Học Tập Phổ Thông Toàn Diện

---

### TỔNG QUAN CHIẾN LƯỢC
Sau cột mốc trình diễn bản Demo Khối 10 tại cuộc thi khởi nghiệp (20/12/2026), StudyHub 2.0 sẽ triển khai kế hoạch thương mại hóa và mở rộng quy mô theo lộ trình 5 giai đoạn có cấu trúc chặt chẽ. Tất cả kiến trúc, module, dữ liệu hạt giống và migration cơ sở dữ liệu đã chuẩn bị trước sẽ được kích hoạt tuần tự.

---

## GIAI ĐOẠN 1: HOÀN THIỆN TOÀN BỘ KHỐI THCS (KHỐI 6, 7, 8, 9)
**Thời gian mục tiêu:** Quý 1/2027  
**Phạm vi:** 4 khối lớp Trung học Cơ sở theo chương trình GDPT 2018 (bộ Kết nối tri thức với cuộc sống & Chân trời sáng tạo).

### 1.1. Mục tiêu và Môn học trọng điểm
- **Toán học (6, 7, 8, 9):**
  - Khối 6 & 7: Số học, Số nguyên, Phân số, Hình học trực quan, Thống kê xác suất cơ bản.
  - Khối 8 & 9: Đa thức, Hằng đẳng thức, Căn thức, Hàm số bậc nhất và bậc hai, Hình học phẳng (Đường tròn, Tam giác đồng dạng), Hệ phương trình bậc nhất hai ẩn.
  - Chuyên đề luyện thi vào Lớp 10 THPT công lập và chuyên.
- **Khoa học tự nhiên (KHTN 6, 7, 8, 9):**
  - Tích hợp 3 phân môn Vật lý – Hóa học – Sinh học theo cấu trúc GDPT 2018.
  - Thí nghiệm ảo, mô hình tương tác 2D/3D (nguyên tử, tế bào, hệ cơ quan, quang học, điện học).
- **Tiếng Anh THCS (Global Success / Friends Plus):**
  - Hệ thống bài học phát âm, ngữ pháp cốt lõi, từ vựng theo chủ điểm học đường và đời sống.
  - Rèn luyện kỹ năng nghe - đọc bám sát cấu trúc đề thi vào 10 các tỉnh/thành phố.
- **Tin học THCS:**
  - Tư duy thuật toán, giải quyết vấn đề, lập trình trực quan (Scratch) và bước đầu làm quen Python.

### 1.2. Các bước triển khai kỹ thuật
1. Nạp seed data bài học cho các môn THCS vào `src/data/seeds/` theo mẫu `curriculumBuilder.ts`.
2. Cập nhật `src/config/curriculumScope.ts`: chuyển trạng thái các khối 6, 7, 8, 9 từ `"planned"` sang `"active"`.
3. Kiểm tra tính tương thích của AI Tutor và chẩn đoán năng lực với dữ liệu KHTN tích hợp.

---

## GIAI ĐOẠN 2: HOÀN THIỆN TOÀN DIỆN KHỐI THPT (KHỐI 11, 12 & ÔN THI TỐT NGHIỆP THPT)
**Thời gian mục tiêu:** Quý 2/2027  
**Phạm vi:** Khối 11, 12 THPT và Module Đột phá Ôn thi Tốt nghiệp THPT & Đánh giá Năng lực (ĐHQG Hà Nội / ĐHQG TP.HCM / ĐHBK Hà Nội).

### 2.1. Mục tiêu và Khối kiến thức chuyên sâu
- **Toán 11 & 12:**
  - Lượng giác, Dãy số, Cấp số cộng/nhân, Giới hạn & Hàm số liên tục.
  - Giải tích 12: Đạo hàm, Khảo sát hàm số, Nguyên hàm, Tích phân và Ứng dụng.
  - Hình học không gian: Tọa độ không gian Oxyz, Vectơ không gian, Khoảng cách và Góc.
  - Xác suất có điều kiện và Thống kê suy luận (chuẩn GDPT 2018 mới).
- **Vật lý, Hóa học, Sinh học 11 & 12:**
  - Dao động cơ, Sóng cơ, Dòng điện xoay chiều, Sóng ánh sáng, Vật lý hạt nhân.
  - Hóa học hữu cơ: Hydrocarbon, Dẫn xuất halogen, Alcohol, Aldehyde, Ester - Lipid, Carbohydrate, Polymer.
  - Di truyền học phân tử, Tiến hóa, Sinh thái học và Ứng dụng công nghệ sinh học.
- **Ngân hàng đề thi thích ứng (Adaptive Test Bank):**
  - Hơn 20.000 câu hỏi trắc nghiệm đúng/sai, trắc nghiệm 4 lựa chọn, và câu hỏi điền đáp số ngắn bám sát cấu trúc đề minh họa mới nhất của Bộ GD&ĐT từ năm 2025.
  - Phân tích điểm mạnh/yếu theo từng chuyên đề thông qua AI Diagnosis.

---

## GIAI ĐOẠN 3: MỞ RỘNG KHO TRI THỨC SỐ & NÂNG CẤP HYBRID RAG KNOWLEDGE ENGINE
**Thời gian mục tiêu:** Quý 3/2027  
**Phạm vi:** Nâng cấp động cơ tri thức AI để tự động hóa trích xuất, kiểm duyệt và cá nhân hóa lộ trình học tập.

### 3.1. Nâng cấp Knowledge Engine đa nguồn
- **Smart URL Extractor & Deep Ingestion:** Tích hợp bộ thu thập và chuẩn hóa bài giảng điện tử từ các cổng tài nguyên giáo dục mở, SGK số hóa.
- **Vector Search & Embedding chuẩn Tiếng Việt:** Lưu trữ tri thức dưới dạng embeddings ngữ nghĩa kết hợp tìm kiếm từ khóa lai (Hybrid Search: BM25 + pgvector).
- **Socratic Knowledge Graph:**
  - Xây dựng đồ thị liên kết tri thức (Knowledge Graph) thể hiện quan hệ tiên quyết: ví dụ học sinh yếu "Tích phân từng phần" sẽ được dẫn lùi về "Quy tắc nhân đạo hàm".
  - AI Tutor tự động điều chỉnh câu hỏi gợi ý phù hợp với vùng phát triển gần nhất (Zone of Proximal Development - Vygotsky).
- **Kiểm định chất lượng nội dung:** Quy trình 2 lớp kết hợp AI thẩm định lỗi sai ngữ cảnh giáo dục và Hội đồng giáo viên cố vấn.

---

## GIAI ĐOẠN 4: KÍCH HOẠT CLOUD POSTGRESQL, SUPABASE AUTH & RBAC PRODUCTION
**Thời gian mục tiêu:** Quý 4/2027  
**Phạm vi:** Di chuyển từ kiến trúc Demo Mode cục bộ sang cơ sở dữ liệu Cloud phân tán quy mô lớn.

### 4.1. Kích hoạt môi trường Production
- Chuyển cấu hình `src/config/appMode.ts` từ `"demo"` sang `"production"`.
- Chạy toàn bộ chuỗi di chuyển cơ sở dữ liệu đã kiểm duyệt:
  `supabase_schema.sql` → `migrations 001 - 017` → `migration 018_ensure_public_profiles_and_schema_sync.sql`.
- Thiết lập RLS (Row Level Security) nghiêm ngặt:
  - Bảo vệ tuyệt đối các trường nhạy cảm: `xp`, `level`, `current_streak`, `account_status`, `role`.
  - Phân quyền RBAC đa cấp: `student`, `teacher`, `school_admin`, `platform_admin`.
- Kích hoạt đăng nhập Google OAuth, Email/Password bảo mật, xác thực 2 lớp (2FA) cho tài khoản quản trị.
- Đồng bộ dữ liệu đa thiết bị theo thời gian thực (Realtime Postgres CDC).

---

## GIAI ĐOẠN 5: TÍCH HỢP HỆ THỐNG THANH TOÁN THỰC & HỢP TÁC NHÀ TRƯỜNG (B2B / B2C)
**Thời gian mục tiêu:** Quý 1/2028  
**Phạm vi:** Hoàn thiện hạ tầng thương mại và mở rộng dịch vụ đến các cơ sở giáo dục.

### 5.1. Cổng thanh toán tài chính chính thức
- Tích hợp API cổng thanh toán quốc gia và quốc tế:
  - **VietQR PRO:** Quét mã QR chuyển khoản tự động khớp lệnh thanh toán trong 3 giây.
  - **Ví điện tử:** MoMo, ZaloPay, VNPay.
  - **Thẻ ngân hàng:** Thẻ ATM nội địa (Napas) và thẻ quốc tế (Visa, Mastercard, JCB).
- Hệ thống hóa đơn điện tử tự động và chính sách dùng thử minh bạch (Trial 7 ngày).

### 5.2. Mở rộng gói giải pháp trường học (StudyHub for Schools)
- Bảng điều khiển dành cho giáo viên: Theo dõi tiến độ cả lớp, giao bài tập tự động chấm, phát hiện học sinh có nguy cơ hổng kiến thức.
- Báo cáo phân tích dữ liệu học tập gửi phụ huynh định kỳ qua Zalo OA hoặc Email.
- Hệ thống giải đấu tri thức liên trường (School Tournament) gắn liền với linh vật PomoPet.

---

## BẢNG TỔNG HỢP TIẾN ĐỘ VÀ SẴN SÀNG KIẾN TRÚC

| Hạng mục / Giai đoạn | Hiện trạng (Demo 20/12) | Sẵn sàng kiến trúc | Mục tiêu hoàn thành |
| :--- | :--- | :--- | :--- |
| **Khối 10 (6 môn KNTT)** | Hoàn thiện 100% | Đã nạp seed & tương tác | 20/12/2026 (Demo) |
| **Khối 6, 7, 8, 9 (THCS)** | Tạm hoãn (Badge "Sắp ra mắt") | Cấu trúc dữ liệu đã sẵn sàng | Q1/2027 (Phase 1) |
| **Khối 11, 12 & Luyện thi** | Tạm hoãn (Badge "Sắp ra mắt") | Cấu trúc dữ liệu đã sẵn sàng | Q2/2027 (Phase 2) |
| **Knowledge Engine & RAG** | Đang chạy Hybrid Demo Engine | Sẵn sàng mở rộng pgvector | Q3/2027 (Phase 3) |
| **Database & Auth Prod** | Local IndexedDB + Demo Auth | 18 SQL Migrations sẵn sàng | Q4/2027 (Phase 4) |
| **Cổng thanh toán thực** | Sandbox giả lập đa gói cước | Sẵn sàng webhook listener | Q1/2028 (Phase 5) |

---
*Tài liệu được thiết lập bởi Đội ngũ Kỹ thuật & Sáng lập StudyHub 2.0 phục vụ Ban Giám khảo Cuộc thi Khởi nghiệp và Kế hoạch Triển khai Thực tế.*
