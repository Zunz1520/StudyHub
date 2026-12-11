# STUDYHUB 2.0 — KHÓA PHẠM VI BẢN DEMO KHỐI LỚP 10 & BẢO LƯU KIẾN TRÚC MỞ RỘNG

## 1. Mục tiêu bản Demo (Startup Competition 20/12/2026)
- Xây dựng một phiên bản StudyHub 2.0 hoàn chỉnh, chạy độc lập không phụ thuộc vào kết nối Supabase ngoài, có dữ liệu thực tế chất lượng cao, phục vụ thuyết trình và trải nghiệm thực tế trước ban giám khảo cuộc thi khởi nghiệp.
- Tập trung sâu sắc vào **Khối 10 – THPT** theo chương trình Giáo dục phổ thông (GDPT) 2018 bộ sách *Kết nối tri thức với cuộc sống*.
- Chứng minh tính khả thi của mô hình học tập cá nhân hóa: Chẩn đoán lỗ hổng tri thức -> Lộ trình thích ứng -> AI Tutor Hybrid (Socratic & Grounded) -> Pomodoro & PomoPet.

---

## 2. Phạm vi sáu môn lớp 10 (GDPT 2018 – Kết nối tri thức)
1. **Toán học 10**:
   - Chương I: Mệnh đề và Tập hợp (Mệnh đề, Phủ định, Lượng từ, Các phép toán trên tập hợp số).
   - Chương II: Bất phương trình và Hệ bất phương trình bậc nhất hai ẩn.
   - Hệ thống bài giảng tương tác, công thức LaTeX, ví dụ giải từng bước, câu hỏi trắc nghiệm và liên kết AI Tutor.
2. **Vật lý 10**:
   - Chương II: Động học (Độ dịch chuyển và quãng đường, Vận tốc và tốc độ, Chuyển động thẳng biến đổi đều).
   - Định luật Newton và bài toán động lực học chất điểm.
   - Phân tích bản chất hiện tượng vật lý, công thức SI, bài tập thực hành.
3. **Hóa học 10**:
   - Chương I: Cấu tạo nguyên tử (Hạt nhân, proton, nơtron, electron, cấu hình electron).
   - Chương II: Bảng tuần hoàn các nguyên tố hóa học & Định luật tuần hoàn.
   - Phương trình phản ứng, cấu hình phân lớp e, quy tắc hóa học.
4. **Sinh học 10**:
   - Giới thiệu sinh học tế bào, phương pháp nghiên cứu sinh học.
   - Thành phần hóa học của tế bào: Các phân tử sinh học (Carbohydrate, Lipid, Protein, Axit nucleic).
   - Cấu trúc tế bào nhân sơ và tế bào nhân thực.
5. **Tiếng Anh 10 (Global Success)**:
   - Unit 1: Family Life (Từ vựng về trách nhiệm gia đình, Ngữ pháp Thì hiện tại đơn vs Hiện tại tiếp diễn).
   - Unit 2: Humans and the Environment.
   - Phát âm, cấu trúc ngữ pháp bám sát khung CEFR và GDPT 2018.
6. **Tin học 10**:
   - Định hướng Khoa học máy tính & Tin học ứng dụng.
   - Biểu diễn thông tin, thuật toán cơ bản, lập trình Python (biến, kiểu dữ liệu, cấu trúc rẽ nhánh, vòng lặp).
   - Ví dụ code, test case đầu vào/đầu ra, giải thích thuật toán.

---

## 3. Danh sách khối lớp tạm hoãn triển khai chi tiết
Nhằm tập trung tối đa nguồn lực vào độ sâu kiến thức khối 10, các khối lớp sau được **tạm hoãn triển khai nội dung chi tiết** (được đánh dấu trạng thái `PLANNED` / `Sắp ra mắt`):
- **Khối THCS**: Khối 6, Khối 7, Khối 8, Khối 9.
- **Khối THPT**: Khối 11, Khối 12.

> **Nguyên tắc bảo lưu cốt lõi**: Tạm hoãn KHÔNG phải là xóa bỏ. Toàn bộ cấu trúc kiểu dữ liệu, metadata, migration cơ sở dữ liệu và route hệ thống cho các khối này được giữ nguyên vẹn 100%.

---

## 4. Các chức năng đã triển khai hoàn thiện trong bản Demo
- **Demo Mode & Demo Authentication**: Đăng nhập qua tài khoản `studyhub.demo` / `StudyHub@2026`, duy trì phiên qua `DemoAuthAdapter` mà không gọi Supabase ngoài.
- **Local Data Persistence**: Đọc/ghi toàn bộ Profile, Todo, Notes, Bài kiểm tra, Lịch học, Lịch sử Pomodoro, XP và Streak trên IndexedDB (`studyhub_demo_db_v2`) và LocalStorage fallback.
- **Learning Hub (Lớp 10)**: Trình khám phá 6 môn học, Lesson Player tương tác, hiển thị công thức LaTeX, ghi chú cá nhân và dấu trang đã lưu.
- **AI Knowledge Diagnosis**: Đánh giá năng lực theo GDPT 2018, hiển thị cây tri thức, chẩn đoán lỗ hổng và đề xuất học tập.
- **AI Tutor Hybrid**: Đa chế độ (Gia sư, Socratic gợi mở, Giải thích sâu, Luyện tập tạo câu hỏi), kết hợp tài liệu chuẩn GDPT 2018 và quét ảnh bài tập OCR.
- **Học tập tập trung & Gamification**: Đồng hồ Pomodoro, Focus Radio, nhạc nền YouTube, PomoPet nuôi thú ảo tăng cấp theo XP.
- **Kế hoạch & Công cụ cộng tác**: Todo, Lịch học tập, Ghi chú nhanh, Thư viện học liệu, Bảng vẽ Whiteboard, Phòng học nhóm WebSockets.
- **Mô phỏng Gói học & Quản trị Demo**: Bảng giá Free / Plus / Pro / Family, thanh toán giả lập kích hoạt quyền lợi, Demo Admin Panel quản lý tài nguyên.

---

## 5. Các chức năng chưa hoàn thiện / Tạm hoãn
- Triển khai bài học chi tiết cho các khối 6, 7, 8, 9, 11, 12 (giữ cấu trúc, gắn nhãn Sắp ra mắt).
- Cổng thanh toán tài chính thật qua ngân hàng/thẻ (đang chạy mô phỏng sandbox an toàn cho cuộc thi).
- Đăng nhập mạng xã hội Google OAuth trên database sản xuất (bảo lưu mã nguồn Supabase cho giai đoạn hậu cuộc thi).

---

## 6. Kiến trúc Curriculum đa tầng có khả năng mở rộng
Hệ thống sử dụng cấu trúc phân cấp chuẩn, sẵn sàng mở rộng ngay khi kích hoạt cấu hình:
```
Curriculum (Chương trình: KNTT, Cánh Diều, Chân Trời Sáng Tạo)
  └── Grade (Khối lớp: 6, 7, 8, 9, 10, 11, 12)
        └── Subject (Môn học: Toán, Lý, Hóa, Sinh, Anh, Tin)
              └── Chapter (Chương chuyên đề)
                    └── Lesson (Bài học tương tác)
                          └── Knowledge Units (Đơn vị tri thức chuẩn hóa)
```

Điều khiển kích hoạt thông qua tập trung tại `src/config/curriculumScope.ts`:
- `GRADE_SCOPE_REGISTRY[grade].status`: `"active"` hoặc `"planned"`.
- Tuyệt đối không hardcode điều kiện `grade === 10` rải rác trong mã nguồn logic.

---

## 7. Cấu trúc dữ liệu
- **`KnowledgeUnit`**: Lưu trữ khái niệm, công thức LaTeX, ví dụ giải, lỗi sai thường gặp, điều kiện áp dụng và trích dẫn nguồn.
- **`DemoFamilySubProfile`**: Hồ sơ học tập học sinh với thông số lớp, cấp học, XP, cấp độ, linh vật PomoPet.
- **`Curriculum` & `KnowledgeNode`**: Định nghĩa cây tri thức, nút chương, nút bài học và quan hệ tiên quyết.
- **`StudySession` & `DailyGoal`**: Nhật ký thời gian học tập và mục tiêu từng môn.

---

## 8. Những module có thể tái sử dụng
- **Bộ máy AI Tutor & RAG Engine**: Có thể áp dụng ngay cho bất kỳ môn học và khối lớp nào chỉ bằng việc nạp Knowledge Units tương ứng.
- **Trình chơi bài giảng `LessonPlayer`**: Linh hoạt hiển thị lý thuyết, công thức, thẻ ghi nhớ và bài tập nhanh cho mọi môn.
- **Hệ thống Gamification & Nhiệm vụ hàng ngày**: Độc lập với khối lớp, tự động thưởng XP và quản lý PomoPet.
- **Hạ tầng cơ sở dữ liệu `LocalDataProvider` & `SupabaseDataProvider`**: Tuân thủ chung một interface `StudyHubDataProvider`.

---

## 9. Những việc cần thực hiện sau cuộc thi
1. Nạp nội dung chương trình THCS (Khối 6, 7, 8, 9) và giai đoạn cuối cấp THPT (Khối 11, 12).
2. Kích hoạt môi trường Supabase Auth & RLS production bằng cách chuyển biến `APP_MODE = "production"`.
3. Chạy toàn bộ các migrations cơ sở dữ liệu `001` đến `018` đã chuẩn bị sẵn trong thư mục `supabase/migrations/`.
4. Kết nối đối tác thanh toán thật (MoMo / VNPay / VietQR) thay thế cho luồng sandbox mô phỏng.

---

## 10. Hướng dẫn mở rộng sang các khối lớp khác
Để kích hoạt một khối lớp mới (ví dụ Lớp 11):
1. Mở file `src/config/curriculumScope.ts`.
2. Thay đổi trạng thái của khối đó:
   ```ts
   11: {
     grade: 11,
     level: "high_school",
     status: "active", // chuyển từ "planned" sang "active"
     badgeLabel: "Đang hỗ trợ",
     description: "Chương trình THPT Lớp 11 GDPT 2018.",
   }
   ```
3. Thêm blueprint bài học tương ứng vào `src/data/seeds/` theo mẫu chuẩn của `curriculumBuilder.ts`.
4. Giao diện Learning Hub và Bộ chọn môn học sẽ tự động hiển thị khối lớp mới mà không cần sửa đổi cấu trúc core của ứng dụng.
