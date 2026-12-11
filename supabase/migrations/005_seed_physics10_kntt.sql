-- =============================================================================
-- StudyHub 2.0 - Phase 3: Pilot Curriculum Seed
-- Migration: 005_seed_physics10_kntt.sql
--
-- Subject: Vật lý (Physics) - Lớp 10 - THPT - GDPT 2018
-- Textbook Series: Kết nối tri thức với cuộc sống
--
-- Content Governance Notice:
--   All chapters and lesson titles align with the published Table of Contents
--   of "Vật lí 10 - Kết nối tri thức với cuộc sống" (7 chapters, 34 lessons).
--   No textbook passages or copyrighted exercises are copied.
--   All seeded items are initialized with `verification_status = 'needs_review'`
--   and must undergo human curriculum review against official publisher PDFs
--   before being promoted to `verified`.
-- =============================================================================

do $$
declare
  v_curr_id uuid;
  -- Chapters
  v_ch1 uuid; v_ch2 uuid; v_ch3 uuid; v_ch4 uuid; v_ch5 uuid; v_ch6 uuid; v_ch7 uuid;
  -- Lessons
  v_l01 uuid; v_l02 uuid; v_l03 uuid;
  v_l04 uuid; v_l05 uuid; v_l06 uuid; v_l07 uuid; v_l08 uuid; v_l09 uuid; v_l10 uuid; v_l11 uuid; v_l12 uuid;
  v_l13 uuid; v_l14 uuid; v_l15 uuid; v_l16 uuid; v_l17 uuid; v_l18 uuid; v_l19 uuid; v_l20 uuid; v_l21 uuid; v_l22 uuid;
  v_l23 uuid; v_l24 uuid; v_l25 uuid; v_l26 uuid; v_l27 uuid;
  v_l28 uuid; v_l29 uuid; v_l30 uuid;
  v_l31 uuid; v_l32 uuid;
  v_l33 uuid; v_l34 uuid;
  -- Key Topic Units (diagnostic granularity)
  v_t_sai_so uuid;
  v_t_do_dich_chuyen uuid;
  v_t_toc_do_van_toc uuid;
  v_t_do_thi_dt uuid;
  v_t_gia_toc uuid;
  v_t_cd_tbdd uuid;
  v_t_roi_tu_do uuid;
  v_t_cd_nem uuid;
  v_t_tong_hop_luc uuid;
  v_t_dl2_newton uuid;
  v_t_ma_sat uuid;
  v_t_moment_luc uuid;
  v_t_cong_co_hoc uuid;
  v_t_dong_the_nang uuid;
  v_t_bao_toan_co_nang uuid;
  v_t_dong_luong uuid;
  v_t_bao_toan_dl uuid;
  v_t_luc_huong_tam uuid;
  -- Concepts
  v_c_d uuid; v_c_v uuid; v_c_a uuid; v_c_tbdd uuid; v_c_g uuid;
  v_c_f_net uuid; v_c_n2 uuid; v_c_f_ms uuid; v_c_m_moment uuid;
  v_c_work uuid; v_c_power uuid; v_c_ke uuid; v_c_pe uuid; v_c_me uuid;
  v_c_momentum uuid; v_c_f_ht uuid;
  -- Skills
  v_s_unit uuid; v_s_graph uuid; v_s_formula uuid; v_s_vector uuid; v_s_exp uuid; v_s_conservation uuid;
begin
  -- 1. Upsert Pilot Curriculum
  insert into public.curricula (
    code,
    title,
    education_level,
    grade,
    subject,
    curriculum_framework,
    textbook_series,
    academic_year,
    description,
    version,
    verification_status,
    source_reference,
    is_active
  )
  values (
    'GDPT2018-THPT-L10-VATLY-KNTT',
    'Vật lý 10 - Kết nối tri thức với cuộc sống',
    'high_school',
    10,
    'Vật lý',
    '2018 General Education Curriculum',
    'Kết nối tri thức với cuộc sống',
    '2024-2025',
    'Chương trình Vật lý lớp 10 theo GDPT 2018, bám sát cấu trúc 7 chương và 34 bài học của bộ sách Kết nối tri thức với cuộc sống. Trạng thái hiện tại: Cần rà soát đối chiếu bản in/PDF chính thức.',
    1,
    'needs_review',
    'Chương trình GDPT 2018 môn Vật lí (Bộ GD&ĐT) & Mục lục SGK Vật lí 10 - Kết nối tri thức với cuộc sống (NXB Giáo dục Việt Nam)',
    true
  )
  on conflict (code) do update
    set title = excluded.title,
        textbook_series = excluded.textbook_series,
        description = excluded.description,
        source_reference = excluded.source_reference
  returning id into v_curr_id;

  if not found or v_curr_id is null then
    raise exception 'Migration 005: curriculum GDPT2018-THPT-L10-VATLY-KNTT could not be resolved.';
  end if;

  -- 2. Register Source Record
  if not exists (
    select 1 from public.curriculum_sources
    where curriculum_id = v_curr_id and isbn_or_code = 'SGK-VL10-KNTT-2018'
  ) then
    insert into public.curriculum_sources (
      curriculum_id, title, source_type, publisher, publication_year, isbn_or_code, notes, verification_status
    )
    values (
      v_curr_id,
      'Sách giáo khoa Vật lí 10 - Kết nối tri thức với cuộc sống (Mục lục chuẩn GDPT 2018)',
      'textbook',
      'Nhà xuất bản Giáo dục Việt Nam',
      2022,
      'SGK-VL10-KNTT-2018',
      'Cần đối chiếu trực tiếp với bản PDF/sách in chính thức của NXBGDVN trước khi chuyển sang trạng thái verified.',
      'needs_review'
    );
  end if;

  -- Helper pattern: upsert chapters (depth 0)
  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, cognitive_levels, verification_status, source_reference, is_active)
  values
    (v_curr_id, null, 'VL10-CH1', 'Chương I. Mở đầu', 'Chương I. Mở đầu', 'chuong-1-mo-dau', 'chapter', 0, 1,
     'Giới thiệu đối tượng, phương pháp học tập Vật lí, quy tắc an toàn phòng thực hành và cách xác định sai số phép đo.',
     'Giới thiệu đối tượng, phương pháp học tập Vật lí, quy tắc an toàn phòng thực hành và cách xác định sai số phép đo.',
     1, array['recognition', 'comprehension']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương I (Bài 1–3)', true),
    (v_curr_id, null, 'VL10-CH2', 'Chương II. Động học', 'Chương II. Động học', 'chuong-2-dong-hoc', 'chapter', 0, 2,
     'Mô tả chuyển động cơ học qua độ dịch chuyển, tốc độ, vận tốc, đồ thị độ dịch chuyển – thời gian, gia tốc, rơi tự do và chuyển động ném.',
     'Mô tả chuyển động cơ học qua độ dịch chuyển, tốc độ, vận tốc, đồ thị độ dịch chuyển – thời gian, gia tốc, rơi tự do và chuyển động ném.',
     3, array['recognition', 'comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II (Bài 4–12)', true),
    (v_curr_id, null, 'VL10-CH3', 'Chương III. Động lực học', 'Chương III. Động lực học', 'chuong-3-dong-luc-hoc', 'chapter', 0, 3,
     'Nghiên cứu nguyên nhân gây ra chuyển động: tổng hợp – phân tích lực, ba định luật Newton, các lực cơ học thường gặp và moment lực.',
     'Nghiên cứu nguyên nhân gây ra chuyển động: tổng hợp – phân tích lực, ba định luật Newton, các lực cơ học thường gặp và moment lực.',
     4, array['recognition', 'comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III (Bài 13–22)', true),
    (v_curr_id, null, 'VL10-CH4', 'Chương IV. Năng lượng, công, công suất', 'Chương IV. Năng lượng, công, công suất', 'chuong-4-nang-luong-cong-cong-suat', 'chapter', 0, 4,
     'Tìm hiểu khái niệm năng lượng, công cơ học, công suất, động năng, thế năng, định luật bảo toàn cơ năng và hiệu suất.',
     'Tìm hiểu khái niệm năng lượng, công cơ học, công suất, động năng, thế năng, định luật bảo toàn cơ năng và hiệu suất.',
     3, array['recognition', 'comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV (Bài 23–27)', true),
    (v_curr_id, null, 'VL10-CH5', 'Chương V. Động lượng', 'Chương V. Động lượng', 'chuong-5-dong-luong', 'chapter', 0, 5,
     'Khái niệm động lượng, xung lượng của lực và định luật bảo toàn động lượng trong các bài toán va chạm.',
     'Khái niệm động lượng, xung lượng của lực và định luật bảo toàn động lượng trong các bài toán va chạm.',
     4, array['recognition', 'comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương V (Bài 28–30)', true),
    (v_curr_id, null, 'VL10-CH6', 'Chương VI. Chuyển động tròn', 'Chương VI. Chuyển động tròn', 'chuong-6-chuyen-dong-tron', 'chapter', 0, 6,
     'Động học chuyển động tròn đều (tốc độ góc, chu kì, tần số) và lực hướng tâm, gia tốc hướng tâm.',
     'Động học chuyển động tròn đều (tốc độ góc, chu kì, tần số) và lực hướng tâm, gia tốc hướng tâm.',
     3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VI (Bài 31–32)', true),
    (v_curr_id, null, 'VL10-CH7', 'Chương VII. Biến dạng của vật rắn. Áp suất chất lỏng', 'Chương VII. Biến dạng của vật rắn. Áp suất chất lỏng', 'chuong-7-bien-dang-ap-suat', 'chapter', 0, 7,
     'Tính chất đàn hồi, định luật Hooke trong biến dạng vật rắn; khối lượng riêng và áp suất chất lỏng.',
     'Tính chất đàn hồi, định luật Hooke trong biến dạng vật rắn; khối lượng riêng và áp suất chất lỏng.',
     3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VII (Bài 33–34)', true)
  on conflict (curriculum_id, code) do update
    set name = excluded.name, title = excluded.title, slug = excluded.slug, sort_order = excluded.sort_order,
        summary = excluded.summary, description = excluded.description, source_reference = excluded.source_reference;

  select id into v_ch1 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH1';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH1'; end if;
  select id into v_ch2 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH2';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH2'; end if;
  select id into v_ch3 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH3';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH3'; end if;
  select id into v_ch4 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH4';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH4'; end if;
  select id into v_ch5 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH5';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH5'; end if;
  select id into v_ch6 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH6';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH6'; end if;
  select id into v_ch7 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-CH7';
  if not found then raise exception 'Migration 005: missing chapter node VL10-CH7'; end if;

  -- 3. Upsert 34 Lessons (depth 1)
  -- Chương I
  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, cognitive_levels, verification_status, source_reference, is_active)
  values
    (v_curr_id, v_ch1, 'VL10-B01', 'Bài 1. Làm quen với Vật lí', 'Bài 1. Làm quen với Vật lí', 'bai-1-lam-quen-voi-vat-li', 'lesson', 1, 1, 'Đối tượng nghiên cứu, vai trò của Vật lí và phương pháp nghiên cứu thực nghiệm, mô hình.', 'Đối tượng nghiên cứu, vai trò của Vật lí và phương pháp nghiên cứu thực nghiệm, mô hình.', 1, array['recognition', 'comprehension']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương I · Bài 1', true),
    (v_curr_id, v_ch1, 'VL10-B02', 'Bài 2. Các quy tắc an toàn trong phòng thực hành Vật lí', 'Bài 2. Các quy tắc an toàn trong phòng thực hành Vật lí', 'bai-2-quy-tac-an-toan-phong-thuc-hanh', 'lesson', 1, 2, 'Nhận biết biển cảnh báo và quy tắc an toàn khi làm thí nghiệm điện, nhiệt, quang.', 'Nhận biết biển cảnh báo và quy tắc an toàn khi làm thí nghiệm điện, nhiệt, quang.', 1, array['recognition', 'comprehension']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương I · Bài 2', true),
    (v_curr_id, v_ch1, 'VL10-B03', 'Bài 3. Thực hành tính sai số trong phép đo. Ghi kết quả đo', 'Bài 3. Thực hành tính sai số trong phép đo. Ghi kết quả đo', 'bai-3-sai-so-phep-do', 'lesson', 1, 3, 'Phân biệt phép đo trực tiếp – gián tiếp, sai số ngẫu nhiên – hệ thống và cách biểu diễn kết quả đo.', 'Phân biệt phép đo trực tiếp – gián tiếp, sai số ngẫu nhiên – hệ thống và cách biểu diễn kết quả đo.', 2, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương I · Bài 3', true),
  -- Chương II
    (v_curr_id, v_ch2, 'VL10-B04', 'Bài 4. Độ dịch chuyển và quãng đường đi được', 'Bài 4. Độ dịch chuyển và quãng đường đi được', 'bai-4-do-dich-chuyen-va-quang-duong', 'lesson', 1, 1, 'Phân biệt đại lượng vectơ độ dịch chuyển và đại lượng vô hướng quãng đường đi được.', 'Phân biệt đại lượng vectơ độ dịch chuyển và đại lượng vô hướng quãng đường đi được.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 4', true),
    (v_curr_id, v_ch2, 'VL10-B05', 'Bài 5. Tốc độ và vận tốc', 'Bài 5. Tốc độ và vận tốc', 'bai-5-toc-do-va-van-toc', 'lesson', 1, 2, 'Khái niệm tốc độ trung bình, tốc độ tức thời, vận tốc trung bình, vận tốc tức thời và tổng hợp vận tốc.', 'Khái niệm tốc độ trung bình, tốc độ tức thời, vận tốc trung bình, vận tốc tức thời và tổng hợp vận tốc.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 5', true),
    (v_curr_id, v_ch2, 'VL10-B06', 'Bài 6. Thực hành: Đo tốc độ của vật chuyển động', 'Bài 6. Thực hành: Đo tốc độ của vật chuyển động', 'bai-6-thuc-hanh-do-toc-do', 'lesson', 1, 3, 'Sử dụng đồng hồ bấm giây và cổng quang điện đo thời gian và xác định tốc độ chuyển động.', 'Sử dụng đồng hồ bấm giây và cổng quang điện đo thời gian và xác định tốc độ chuyển động.', 2, array['application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 6', true),
    (v_curr_id, v_ch2, 'VL10-B07', 'Bài 7. Đồ thị độ dịch chuyển – thời gian', 'Bài 7. Đồ thị độ dịch chuyển – thời gian', 'bai-7-do-thi-do-dich-chuyen-thoi-gian', 'lesson', 1, 4, 'Vẽ và đọc đồ thị d-t của chuyển động thẳng đều; xác định vận tốc từ độ dốc đồ thị.', 'Vẽ và đọc đồ thị d-t của chuyển động thẳng đều; xác định vận tốc từ độ dốc đồ thị.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 7', true),
    (v_curr_id, v_ch2, 'VL10-B08', 'Bài 8. Chuyển động biến đổi. Gia tốc', 'Bài 8. Chuyển động biến đổi. Gia tốc', 'bai-8-chuyen-dong-bien-doi-gia-toc', 'lesson', 1, 5, 'Khái niệm chuyển động biến đổi, vectơ gia tốc và dấu của gia tốc trong chuyển động nhanh dần/chậm dần.', 'Khái niệm chuyển động biến đổi, vectơ gia tốc và dấu của gia tốc trong chuyển động nhanh dần/chậm dần.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 8', true),
    (v_curr_id, v_ch2, 'VL10-B09', 'Bài 9. Chuyển động thẳng biến đổi đều', 'Bài 9. Chuyển động thẳng biến đổi đều', 'bai-9-chuyen-dong-thang-bien-doi-deu', 'lesson', 1, 6, 'Các công thức vận tốc, độ dịch chuyển, liên hệ độc lập thời gian và đồ thị v-t.', 'Các công thức vận tốc, độ dịch chuyển, liên hệ độc lập thời gian và đồ thị v-t.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 9', true),
    (v_curr_id, v_ch2, 'VL10-B10', 'Bài 10. Sự rơi tự do', 'Bài 10. Sự rơi tự do', 'bai-10-su-roi-tu-do', 'lesson', 1, 7, 'Đặc điểm sự rơi tự do, gia tốc rơi tự do g và vận dụng công thức chuyển động thẳng nhanh dần đều.', 'Đặc điểm sự rơi tự do, gia tốc rơi tự do g và vận dụng công thức chuyển động thẳng nhanh dần đều.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 10', true),
    (v_curr_id, v_ch2, 'VL10-B11', 'Bài 11. Thực hành: Đo gia tốc rơi tự do', 'Bài 11. Thực hành: Đo gia tốc rơi tự do', 'bai-11-thuc-hanh-do-gia-toc-roi-tu-do', 'lesson', 1, 8, 'Bố trí thí nghiệm, xử lí số liệu và tính sai số phép đo gia tốc rơi tự do.', 'Bố trí thí nghiệm, xử lí số liệu và tính sai số phép đo gia tốc rơi tự do.', 3, array['application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 11', true),
    (v_curr_id, v_ch2, 'VL10-B12', 'Bài 12. Chuyển động ném', 'Bài 12. Chuyển động ném', 'bai-12-chuyen-dong-nem', 'lesson', 1, 9, 'Phân tích chuyển động ném ngang và ném xiên thành hai thành phần độc lập theo hai trục tọa độ.', 'Phân tích chuyển động ném ngang và ném xiên thành hai thành phần độc lập theo hai trục tọa độ.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương II · Bài 12', true),
  -- Chương III
    (v_curr_id, v_ch3, 'VL10-B13', 'Bài 13. Tổng hợp và phân tích lực. Cân bằng lực', 'Bài 13. Tổng hợp và phân tích lực. Cân bằng lực', 'bai-13-tong-hop-va-phan-tich-luc', 'lesson', 1, 1, 'Quy tắc hình bình hành tổng hợp lực đồng quy, phân tích lực và điều kiện cân bằng chất điểm.', 'Quy tắc hình bình hành tổng hợp lực đồng quy, phân tích lực và điều kiện cân bằng chất điểm.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 13', true),
    (v_curr_id, v_ch3, 'VL10-B14', 'Bài 14. Định luật 1 Newton', 'Bài 14. Định luật 1 Newton', 'bai-14-dinh-luat-1-newton', 'lesson', 1, 2, 'Nội dung định luật quán tính và ý nghĩa vật lí của quán tính.', 'Nội dung định luật quán tính và ý nghĩa vật lí của quán tính.', 2, array['recognition', 'comprehension']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 14', true),
    (v_curr_id, v_ch3, 'VL10-B15', 'Bài 15. Định luật 2 Newton', 'Bài 15. Định luật 2 Newton', 'bai-15-dinh-luat-2-newton', 'lesson', 1, 3, 'Mối liên hệ định lượng giữa lực tổng hợp, khối lượng quán tính và gia tốc.', 'Mối liên hệ định lượng giữa lực tổng hợp, khối lượng quán tính và gia tốc.', 4, array['recognition', 'comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 15', true),
    (v_curr_id, v_ch3, 'VL10-B16', 'Bài 16. Định luật 3 Newton', 'Bài 16. Định luật 3 Newton', 'bai-16-dinh-luat-3-newton', 'lesson', 1, 4, 'Đặc điểm cặp lực trực đối tương tác giữa hai vật.', 'Đặc điểm cặp lực trực đối tương tác giữa hai vật.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 16', true),
    (v_curr_id, v_ch3, 'VL10-B17', 'Bài 17. Trọng lực và lực căng', 'Bài 17. Trọng lực và lực căng', 'bai-17-trong-luc-va-luc-cang', 'lesson', 1, 5, 'Phân biệt trọng lượng và khối lượng; biểu diễn và tính trọng lực, lực căng dây.', 'Phân biệt trọng lượng và khối lượng; biểu diễn và tính trọng lực, lực căng dây.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 17', true),
    (v_curr_id, v_ch3, 'VL10-B18', 'Bài 18. Lực ma sát', 'Bài 18. Lực ma sát', 'bai-18-luc-ma-sat', 'lesson', 1, 6, 'Ma sát trượt, ma sát nghỉ, hệ số ma sát và vai trò của lực ma sát trong đời sống.', 'Ma sát trượt, ma sát nghỉ, hệ số ma sát và vai trò của lực ma sát trong đời sống.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 18', true),
    (v_curr_id, v_ch3, 'VL10-B19', 'Bài 19. Lực cản và lực nâng', 'Bài 19. Lực cản và lực nâng', 'bai-19-luc-can-va-luc-nang', 'lesson', 1, 7, 'Lực cản của chất lưu phụ thuộc vận tốc và hình dạng; lực đẩy Archimedes và lực nâng khí động.', 'Lực cản của chất lưu phụ thuộc vận tốc và hình dạng; lực đẩy Archimedes và lực nâng khí động.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 19', true),
    (v_curr_id, v_ch3, 'VL10-B20', 'Bài 20. Một số ví dụ về cách giải các bài toán thuộc phần động lực học', 'Bài 20. Một số ví dụ về cách giải các bài toán thuộc phần động lực học', 'bai-20-phuong-phap-dong-luc-hoc', 'lesson', 1, 8, 'Phương pháp chiếu phương trình định luật 2 Newton lên hệ trục tọa độ để giải bài toán chuyển động.', 'Phương pháp chiếu phương trình định luật 2 Newton lên hệ trục tọa độ để giải bài toán chuyển động.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 20', true),
    (v_curr_id, v_ch3, 'VL10-B21', 'Bài 21. Moment lực. Cân bằng của vật rắn', 'Bài 21. Moment lực. Cân bằng của vật rắn', 'bai-21-moment-luc-can-bang-vat-ran', 'lesson', 1, 9, 'Moment lực đối với trục quay, quy tắc moment và điều kiện cân bằng tổng quát của vật rắn.', 'Moment lực đối với trục quay, quy tắc moment và điều kiện cân bằng tổng quát của vật rắn.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 21', true),
    (v_curr_id, v_ch3, 'VL10-B22', 'Bài 22. Thực hành: Tổng hợp lực', 'Bài 22. Thực hành: Tổng hợp lực', 'bai-22-thuc-hanh-tong-hop-luc', 'lesson', 1, 10, 'Thí nghiệm kiểm chứng quy tắc tổng hợp hai lực đồng quy và hai lực song song cùng chiều.', 'Thí nghiệm kiểm chứng quy tắc tổng hợp hai lực đồng quy và hai lực song song cùng chiều.', 3, array['application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương III · Bài 22', true),
  -- Chương IV
    (v_curr_id, v_ch4, 'VL10-B23', 'Bài 23. Năng lượng. Công cơ học', 'Bài 23. Năng lượng. Công cơ học', 'bai-23-nang-luong-cong-co-hoc', 'lesson', 1, 1, 'Chuyển hóa năng lượng, định nghĩa và công thức tính công của lực không đổi.', 'Chuyển hóa năng lượng, định nghĩa và công thức tính công của lực không đổi.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV · Bài 23', true),
    (v_curr_id, v_ch4, 'VL10-B24', 'Bài 24. Công suất', 'Bài 24. Công suất', 'bai-24-cong-suat', 'lesson', 1, 2, 'Định nghĩa, ý nghĩa vật lí, đơn vị công suất và mối liên hệ giữa công suất, lực và vận tốc.', 'Định nghĩa, ý nghĩa vật lí, đơn vị công suất và mối liên hệ giữa công suất, lực và vận tốc.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV · Bài 24', true),
    (v_curr_id, v_ch4, 'VL10-B25', 'Bài 25. Động năng, thế năng', 'Bài 25. Động năng, thế năng', 'bai-25-dong-nang-the-nang', 'lesson', 1, 3, 'Biểu thức động năng, thế năng trọng trường và định lí động năng.', 'Biểu thức động năng, thế năng trọng trường và định lí động năng.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV · Bài 25', true),
    (v_curr_id, v_ch4, 'VL10-B26', 'Bài 26. Cơ năng và định luật bảo toàn cơ năng', 'Bài 26. Cơ năng và định luật bảo toàn cơ năng', 'bai-26-co-nang-va-bao-toan-co-nang', 'lesson', 1, 4, 'Chuyển hóa động năng – thế năng và vận dụng bảo toàn cơ năng trong trường trọng lực.', 'Chuyển hóa động năng – thế năng và vận dụng bảo toàn cơ năng trong trường trọng lực.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV · Bài 26', true),
    (v_curr_id, v_ch4, 'VL10-B27', 'Bài 27. Hiệu suất', 'Bài 27. Hiệu suất', 'bai-27-hieu-suat', 'lesson', 1, 5, 'Phân biệt năng lượng có ích và năng lượng hao phí; tính hiệu suất động cơ và thiết bị.', 'Phân biệt năng lượng có ích và năng lượng hao phí; tính hiệu suất động cơ và thiết bị.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương IV · Bài 27', true),
  -- Chương V
    (v_curr_id, v_ch5, 'VL10-B28', 'Bài 28. Động lượng', 'Bài 28. Động lượng', 'bai-28-dong-luong', 'lesson', 1, 1, 'Định nghĩa vectơ động lượng, xung lượng của lực và dạng tổng quát định luật 2 Newton.', 'Định nghĩa vectơ động lượng, xung lượng của lực và dạng tổng quát định luật 2 Newton.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương V · Bài 28', true),
    (v_curr_id, v_ch5, 'VL10-B29', 'Bài 29. Định luật bảo toàn động lượng', 'Bài 29. Định luật bảo toàn động lượng', 'bai-29-dinh-luat-bao-toan-dong-luong', 'lesson', 1, 2, 'Hệ kín, phát biểu bảo toàn động lượng và bài toán va chạm mềm, va chạm đàn hồi, chuyển động phản lực.', 'Hệ kín, phát biểu bảo toàn động lượng và bài toán va chạm mềm, va chạm đàn hồi, chuyển động phản lực.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương V · Bài 29', true),
    (v_curr_id, v_ch5, 'VL10-B30', 'Bài 30. Thực hành: Xác định động lượng của vật trước và sau va chạm', 'Bài 30. Thực hành: Xác định động lượng của vật trước và sau va chạm', 'bai-30-thuc-hanh-dong-luong-va-cham', 'lesson', 1, 3, 'Đo vận tốc hai xe trước và sau va chạm trên đệm khí để kiểm nghiệm bảo toàn động lượng.', 'Đo vận tốc hai xe trước và sau va chạm trên đệm khí để kiểm nghiệm bảo toàn động lượng.', 3, array['application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương V · Bài 30', true),
  -- Chương VI
    (v_curr_id, v_ch6, 'VL10-B31', 'Bài 31. Động học của chuyển động tròn đều', 'Bài 31. Động học của chuyển động tròn đều', 'bai-31-dong-hoc-chuyen-dong-tron-deu', 'lesson', 1, 1, 'Độ dịch chuyển góc, radian, tốc độ góc, tốc độ dài, chu kì và tần số.', 'Độ dịch chuyển góc, radian, tốc độ góc, tốc độ dài, chu kì và tần số.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VI · Bài 31', true),
    (v_curr_id, v_ch6, 'VL10-B32', 'Bài 32. Lực hướng tâm và gia tốc hướng tâm', 'Bài 32. Lực hướng tâm và gia tốc hướng tâm', 'bai-32-luc-huong-tam-va-gia-toc-huong-tam', 'lesson', 1, 2, 'Chiều và độ lớn gia tốc hướng tâm, lực hướng tâm trong các chuyển động tròn thực tế.', 'Chiều và độ lớn gia tốc hướng tâm, lực hướng tâm trong các chuyển động tròn thực tế.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VI · Bài 32', true),
  -- Chương VII
    (v_curr_id, v_ch7, 'VL10-B33', 'Bài 33. Biến dạng của vật rắn', 'Bài 33. Biến dạng của vật rắn', 'bai-33-bien-dang-cua-vat-ran', 'lesson', 1, 1, 'Biến dạng kéo/nén, giới hạn đàn hồi và định luật Hooke cho lò xo.', 'Biến dạng kéo/nén, giới hạn đàn hồi và định luật Hooke cho lò xo.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VII · Bài 33', true),
    (v_curr_id, v_ch7, 'VL10-B34', 'Bài 34. Khối lượng riêng. Áp suất chất lỏng', 'Bài 34. Khối lượng riêng. Áp suất chất lỏng', 'bai-34-khoi-luong-rieng-ap-suat-chat-long', 'lesson', 1, 2, 'Công thức khối lượng riêng, áp suất và độ chênh lệch áp suất theo độ sâu chất lỏng.', 'Công thức khối lượng riêng, áp suất và độ chênh lệch áp suất theo độ sâu chất lỏng.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Chương VII · Bài 34', true)
  on conflict (curriculum_id, code) do update
    set parent_id = excluded.parent_id, name = excluded.name, title = excluded.title, slug = excluded.slug,
        sort_order = excluded.sort_order, summary = excluded.summary, description = excluded.description,
        source_reference = excluded.source_reference;

  -- Lookup lesson IDs
  select id into v_l03 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B03';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B03'; end if;
  select id into v_l04 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B04';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B04'; end if;
  select id into v_l05 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B05';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B05'; end if;
  select id into v_l07 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B07';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B07'; end if;
  select id into v_l08 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B08';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B08'; end if;
  select id into v_l09 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B09';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B09'; end if;
  select id into v_l10 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B10';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B10'; end if;
  select id into v_l12 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B12';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B12'; end if;
  select id into v_l13 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B13';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B13'; end if;
  select id into v_l15 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B15';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B15'; end if;
  select id into v_l18 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B18';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B18'; end if;
  select id into v_l21 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B21';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B21'; end if;
  select id into v_l23 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B23';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B23'; end if;
  select id into v_l24 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B24';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B24'; end if;
  select id into v_l25 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B25';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B25'; end if;
  select id into v_l26 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B26';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B26'; end if;
  select id into v_l28 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B28';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B28'; end if;
  select id into v_l29 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B29';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B29'; end if;
  select id into v_l31 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B31';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B31'; end if;
  select id into v_l32 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B32';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B32'; end if;
  select id into v_l33 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B33';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B33'; end if;
  select id into v_l34 from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B34';
  if not found then raise exception 'Migration 005: missing lesson node VL10-B34'; end if;

  -- 4. Granular Topic Units (depth 2) breaking core lessons into diagnosable knowledge units
  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, cognitive_levels, verification_status, source_reference, is_active)
  values
    (v_curr_id, v_l03, 'VL10-B03-T1', 'Tính sai số tuyệt đối và sai số tỉ đối', 'Tính sai số tuyệt đối và sai số tỉ đối', 'tinh-sai-so-tuyet-doi-va-ti-doi', 'topic', 2, 1, 'Xác định giá trị trung bình, sai số ngẫu nhiên, sai số dụng cụ và cách ghi kết quả đo chuẩn xác.', 'Xác định giá trị trung bình, sai số ngẫu nhiên, sai số dụng cụ và cách ghi kết quả đo chuẩn xác.', 2, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 3', true),
    (v_curr_id, v_l04, 'VL10-B04-T1', 'Phân biệt quãng đường s và độ dịch chuyển d', 'Phân biệt quãng đường s và độ dịch chuyển d', 'phan-biet-quang-duong-va-do-dich-chuyen', 'topic', 2, 1, 'Xác định độ lớn và hướng của độ dịch chuyển tổng hợp trong chuyển động thẳng đổi chiều hoặc vuông góc.', 'Xác định độ lớn và hướng của độ dịch chuyển tổng hợp trong chuyển động thẳng đổi chiều hoặc vuông góc.', 2, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 4', true),
    (v_curr_id, v_l05, 'VL10-B05-T1', 'Vận tốc trung bình, tức thời và cộng vận tốc', 'Vận tốc trung bình, tức thời và cộng vận tốc', 'van-toc-trung-binh-va-cong-van-toc', 'topic', 2, 1, 'Phân biệt tốc độ và vận tốc; áp dụng công thức cộng vận tốc cùng phương và vuông góc.', 'Phân biệt tốc độ và vận tốc; áp dụng công thức cộng vận tốc cùng phương và vuông góc.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 5', true),
    (v_curr_id, v_l07, 'VL10-B07-T1', 'Đọc và phân tích đồ thị độ dịch chuyển – thời gian (d-t)', 'Đọc và phân tích đồ thị độ dịch chuyển – thời gian (d-t)', 'doc-do-thi-do-dich-chuyen-thoi-gian', 'topic', 2, 1, 'Xác định trạng thái đứng yên, chiều chuyển động và vận tốc từ hệ số góc đồ thị d-t.', 'Xác định trạng thái đứng yên, chiều chuyển động và vận tốc từ hệ số góc đồ thị d-t.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 7', true),
    (v_curr_id, v_l08, 'VL10-B08-T1', 'Gia tốc và dấu của gia tốc trong chuyển động biến đổi', 'Gia tốc và dấu của gia tốc trong chuyển động biến đổi', 'gia-toc-va-dau-cua-gia-toc', 'topic', 2, 1, 'Tính gia tốc trung bình a = Δv/Δt và nhận biết chuyển động nhanh dần/chậm dần dựa vào dấu a·v.', 'Tính gia tốc trung bình a = Δv/Δt và nhận biết chuyển động nhanh dần/chậm dần dựa vào dấu a·v.', 3, array['recognition', 'comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 8', true),
    (v_curr_id, v_l09, 'VL10-B09-T1', 'Hệ phương trình chuyển động thẳng biến đổi đều & đồ thị v-t', 'Hệ phương trình chuyển động thẳng biến đổi đều & đồ thị v-t', 'phuong-trinh-chuyen-dong-thang-bien-doi-deu', 'topic', 2, 1, 'Vận dụng v = v0 + at, d = v0t + 1/2 at², v² - v0² = 2ad và tính độ dịch chuyển bằng diện tích đồ thị v-t.', 'Vận dụng v = v0 + at, d = v0t + 1/2 at², v² - v0² = 2ad và tính độ dịch chuyển bằng diện tích đồ thị v-t.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 9', true),
    (v_curr_id, v_l10, 'VL10-B10-T1', 'Bài toán sự rơi tự do theo phương thẳng đứng', 'Bài toán sự rơi tự do theo phương thẳng đứng', 'bai-toan-su-roi-tu-do', 'topic', 2, 1, 'Tính thời gian rơi, vận tốc chạm đất và quãng đường đi được trong giây thứ n.', 'Tính thời gian rơi, vận tốc chạm đất và quãng đường đi được trong giây thứ n.', 3, array['application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 10', true),
    (v_curr_id, v_l12, 'VL10-B12-T1', 'Phân tích quỹ đạo chuyển động ném ngang và ném xiên', 'Phân tích quỹ đạo chuyển động ném ngang và ném xiên', 'phan-tich-chuyen-dong-nem', 'topic', 2, 1, 'Xác định thời gian bay, tầm xa, độ cao cực đại bằng cách tách chuyển động theo hai trục Ox, Oy.', 'Xác định thời gian bay, tầm xa, độ cao cực đại bằng cách tách chuyển động theo hai trục Ox, Oy.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 12', true),
    (v_curr_id, v_l13, 'VL10-B13-T1', 'Quy tắc hình bình hành và điều kiện cân bằng lực', 'Quy tắc hình bình hành và điều kiện cân bằng lực', 'tong-hop-luc-va-can-bang', 'topic', 2, 1, 'Tính hợp lực của hai lực hợp với nhau góc α và phân tích lực theo hai phương vuông góc.', 'Tính hợp lực của hai lực hợp với nhau góc α và phân tích lực theo hai phương vuông góc.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 13', true),
    (v_curr_id, v_l15, 'VL10-B15-T1', 'Định luật 2 Newton và bài toán tìm gia tốc từ hợp lực', 'Định luật 2 Newton và bài toán tìm gia tốc từ hợp lực', 'dinh-luat-2-newton-va-gia-toc', 'topic', 2, 1, 'Thiết lập phương trình vectơ F_hl = m·a và chiếu lên hệ trục tọa độ gắn với vật.', 'Thiết lập phương trình vectơ F_hl = m·a và chiếu lên hệ trục tọa độ gắn với vật.', 4, array['comprehension', 'application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 15 & Bài 20', true),
    (v_curr_id, v_l18, 'VL10-B18-T1', 'Xác định lực ma sát trượt trên mặt phẳng ngang và nghiêng', 'Xác định lực ma sát trượt trên mặt phẳng ngang và nghiêng', 'luc-ma-sat-truot-ngang-nghieng', 'topic', 2, 1, 'Xác định áp lực N và tính F_ms = μN trong chuyển động trên mặt ngang và mặt phẳng nghiêng.', 'Xác định áp lực N và tính F_ms = μN trong chuyển động trên mặt ngang và mặt phẳng nghiêng.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 18', true),
    (v_curr_id, v_l21, 'VL10-B21-T1', 'Moment lực và quy tắc cân bằng vật rắn có trục quay', 'Moment lực và quy tắc cân bằng vật rắn có trục quay', 'moment-luc-va-quy-tac-can-bang', 'topic', 2, 1, 'Xác định cánh tay đòn d và áp dụng điều kiện ∑M_cùng = ∑M_ngược.', 'Xác định cánh tay đòn d và áp dụng điều kiện ∑M_cùng = ∑M_ngược.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 21', true),
    (v_curr_id, v_l23, 'VL10-B23-T1', 'Tính công cơ học với lực hợp góc α so với độ dịch chuyển', 'Tính công cơ học với lực hợp góc α so với độ dịch chuyển', 'tinh-cong-co-hoc', 'topic', 2, 1, 'Vận dụng A = F·d·cosα và phân biệt công phát động, công cản, công bằng 0.', 'Vận dụng A = F·d·cosα và phân biệt công phát động, công cản, công bằng 0.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 23', true),
    (v_curr_id, v_l25, 'VL10-B25-T1', 'Động năng, thế năng trọng trường và định lí động năng', 'Động năng, thế năng trọng trường và định lí động năng', 'dong-nang-the-nang-dinh-li-dong-nang', 'topic', 2, 1, 'Tính Wđ = 1/2 mv², Wt = mgh và liên hệ độ biến thiên động năng với công ngoại lực.', 'Tính Wđ = 1/2 mv², Wt = mgh và liên hệ độ biến thiên động năng với công ngoại lực.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 25', true),
    (v_curr_id, v_l26, 'VL10-B26-T1', 'Vận dụng định luật bảo toàn cơ năng trong trường trọng lực', 'Vận dụng định luật bảo toàn cơ năng trong trường trọng lực', 'bao-toan-co-nang-trong-truong-trong-luc', 'topic', 2, 1, 'Chọn mốc thế năng phù hợp, thiết lập W1 = W2 khi bỏ qua ma sát hoặc tính công lực cản khi có ma sát.', 'Chọn mốc thế năng phù hợp, thiết lập W1 = W2 khi bỏ qua ma sát hoặc tính công lực cản khi có ma sát.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 26', true),
    (v_curr_id, v_l28, 'VL10-B28-T1', 'Động lượng và xung lượng của lực', 'Động lượng và xung lượng của lực', 'dong-luong-va-xung-luong', 'topic', 2, 1, 'Tính động lượng p = m·v, xung lượng F·Δt và độ biến thiên vectơ động lượng Δp.', 'Tính động lượng p = m·v, xung lượng F·Δt và độ biến thiên vectơ động lượng Δp.', 3, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 28', true),
    (v_curr_id, v_l29, 'VL10-B29-T1', 'Bài toán va chạm và chuyển động bằng phản lực', 'Bài toán va chạm và chuyển động bằng phản lực', 'bai-toan-va-cham-bao-toan-dong-luong', 'topic', 2, 1, 'Nhận diện hệ kín và giải phương trình vectơ p_trước = p_sau trong va chạm mềm và nổ đạn.', 'Nhận diện hệ kín và giải phương trình vectơ p_trước = p_sau trong va chạm mềm và nổ đạn.', 4, array['application', 'high_application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 29', true),
    (v_curr_id, v_l32, 'VL10-B32-T1', 'Gia tốc hướng tâm và lực hướng tâm trong chuyển động tròn đều', 'Gia tốc hướng tâm và lực hướng tâm trong chuyển động tròn đều', 'gia-toc-va-luc-huong-tam', 'topic', 2, 1, 'Xác định hợp lực đóng vai trò lực hướng tâm và tính F_ht = mv²/r = mω²r.', 'Xác định hợp lực đóng vai trò lực hướng tâm và tính F_ht = mv²/r = mω²r.', 4, array['comprehension', 'application']::text[], 'needs_review', 'SGK Vật lí 10 KNTT · Bài 32', true)
  on conflict (curriculum_id, code) do update
    set parent_id = excluded.parent_id, name = excluded.name, title = excluded.title, slug = excluded.slug,
        summary = excluded.summary, description = excluded.description, difficulty_level = excluded.difficulty_level,
        cognitive_levels = excluded.cognitive_levels, source_reference = excluded.source_reference;

  -- Lookup Topic IDs
  select id into v_t_sai_so from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B03-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B03-T1'; end if;
  select id into v_t_do_dich_chuyen from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B04-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B04-T1'; end if;
  select id into v_t_toc_do_van_toc from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B05-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B05-T1'; end if;
  select id into v_t_do_thi_dt from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B07-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B07-T1'; end if;
  select id into v_t_gia_toc from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B08-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B08-T1'; end if;
  select id into v_t_cd_tbdd from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B09-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B09-T1'; end if;
  select id into v_t_roi_tu_do from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B10-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B10-T1'; end if;
  select id into v_t_cd_nem from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B12-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B12-T1'; end if;
  select id into v_t_tong_hop_luc from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B13-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B13-T1'; end if;
  select id into v_t_dl2_newton from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B15-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B15-T1'; end if;
  select id into v_t_ma_sat from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B18-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B18-T1'; end if;
  select id into v_t_moment_luc from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B21-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B21-T1'; end if;
  select id into v_t_cong_co_hoc from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B23-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B23-T1'; end if;
  select id into v_t_dong_the_nang from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B25-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B25-T1'; end if;
  select id into v_t_bao_toan_co_nang from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B26-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B26-T1'; end if;
  select id into v_t_dong_luong from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B28-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B28-T1'; end if;
  select id into v_t_bao_toan_dl from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B29-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B29-T1'; end if;
  select id into v_t_luc_huong_tam from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B32-T1';
  if not found then raise exception 'Migration 005: missing topic node VL10-B32-T1'; end if;

  -- 5. Structured Vietnamese Learning Objectives (relational + synced JSON summary)
  insert into public.learning_objectives (
    curriculum_id, knowledge_node_id, code, description, action_verb, cognitive_level, assessment_criteria, sort_order, verification_status, source_reference
  )
  values
    (v_curr_id, v_t_sai_so, 'OBJ-VL10-B03-01',
     'Tính được giá trị trung bình, sai số tuyệt đối và sai số tỉ đối từ bảng số liệu đo thực nghiệm và ghi đúng quy chuẩn.',
     'tính toán', 'application',
     '["Tính đúng giá trị trung bình cộng của các lần đo", "Xác định đúng sai số ngẫu nhiên trung bình và sai số dụng cụ", "Ghi kết quả dưới dạng x = x_tb ± Δx với số chữ số có nghĩa phù hợp"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 3'),
    (v_curr_id, v_t_do_dich_chuyen, 'OBJ-VL10-B04-01',
     'Phân biệt được quãng đường đi được và độ dịch chuyển dựa trên quỹ đạo chuyển động thực tế.',
     'phân biệt', 'comprehension',
     '["Nêu được quãng đường là đại lượng vô hướng luôn không âm", "Xác định được điểm đầu và điểm cuối để vẽ vectơ độ dịch chuyển", "Tính được tổng độ dịch chuyển khi vật chuyển động đổi chiều"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 4'),
    (v_curr_id, v_t_toc_do_van_toc, 'OBJ-VL10-B05-01',
     'Vận dụng được công thức tính tốc độ trung bình, vận tốc trung bình và công thức cộng vận tốc cùng phương hoặc vuông góc.',
     'vận dụng', 'application',
     '["Phân biệt tốc độ trung bình (s/t) và vận tốc trung bình (d/t)", "Quy đổi chính xác đơn vị km/h sang m/s", "Xác định đúng vật chuyển động, hệ quy chiếu chuyển động và hệ quy chiếu đứng yên"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 5'),
    (v_curr_id, v_t_do_thi_dt, 'OBJ-VL10-B07-01',
     'Đọc được trạng thái chuyển động và xác định được vận tốc của vật từ độ dốc của đồ thị độ dịch chuyển – thời gian (d-t).',
     'phân tích', 'application',
     '["Nhận biết đoạn đồ thị nằm ngang ứng với trạng thái đứng yên", "Xác định chiều chuyển động dựa vào dấu độ dốc", "Tính đúng vận tốc v = Δd / Δt từ hai điểm trên đoạn thẳng"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 7'),
    (v_curr_id, v_t_gia_toc, 'OBJ-VL10-B08-01',
     'Tính được gia tốc và xác định được chuyển động nhanh dần hay chậm dần thông qua dấu của vectơ vận tốc và gia tốc.',
     'xác định', 'comprehension',
     '["Tính đúng độ lớn và đơn vị m/s² của gia tốc a = (v - v0)/Δt", "Nhận biết a·v > 0 là nhanh dần và a·v < 0 là chậm dần"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 8'),
    (v_curr_id, v_t_cd_tbdd, 'OBJ-VL10-B09-01',
     'Vận dụng hệ phương trình chuyển động thẳng biến đổi đều và đồ thị vận tốc – thời gian để tìm vận tốc, gia tốc, quãng đường.',
     'vận dụng', 'application',
     '["Chọn đúng chiều dương trục tọa độ và dấu của v0, a", "Lựa chọn chính xác công thức phù hợp dữ kiện (có t hay độc lập t)", "Tính được độ dịch chuyển bằng diện tích hình thang/tam giác dưới đường v-t"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 9'),
    (v_curr_id, v_t_roi_tu_do, 'OBJ-VL10-B10-01',
     'Giải được các bài toán về sự rơi tự do bằng công thức chuyển động thẳng nhanh dần đều không vận tốc đầu với gia tốc g.',
     'giải quyết', 'application',
     '["Nêu được điều kiện để xem một vật rơi tự do", "Áp dụng đúng h = 1/2 gt², v = gt, v² = 2gh", "Tính được quãng đường vật rơi trong giây cuối cùng hoặc giây thứ n"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 10'),
    (v_curr_id, v_t_cd_nem, 'OBJ-VL10-B12-01',
     'Phân tích được chuyển động ném ngang và ném xiên theo hai phương vuông góc để tính thời gian bay, độ cao cực đại và tầm xa.',
     'phân tích', 'high_application',
     '["Tách chuyển động theo phương ngang (thẳng đều) và phương thẳng đứng (biến đổi đều)", "Xác định đúng vận tốc ban đầu v0x, v0y", "Tính đúng tầm xa L và phương trình quỹ đạo dạng parabol"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 12'),
    (v_curr_id, v_t_tong_hop_luc, 'OBJ-VL10-B13-01',
     'Thực hiện được tổng hợp hai lực đồng quy và phân tích lực theo hai phương vuông góc để giải bài toán cân bằng chất điểm.',
     'tổng hợp', 'application',
     '["Áp dụng quy tắc hình bình hành và công thức cosin tính hợp lực", "Phân tích đúng thành phần F_x = F·cosα, F_y = F·sinα", "Thiết lập điều kiện cân bằng ∑F_x = 0 và ∑F_y = 0"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 13'),
    (v_curr_id, v_t_dl2_newton, 'OBJ-VL10-B15-01',
     'Vận dụng định luật 2 Newton (F = m·a) theo phương pháp động lực học để xác định gia tốc hoặc lực tác dụng lên vật.',
     'vận dụng', 'application',
     '["Biểu diễn đầy đủ các lực tác dụng lên vật", "Chiếu đúng phương trình vectơ ∑F = m·a lên hai trục Ox, Oy", "Giải được hệ phương trình tìm gia tốc a và phản lực N"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 15 & 20'),
    (v_curr_id, v_t_ma_sat, 'OBJ-VL10-B18-01',
     'Phân biệt được lực ma sát nghỉ và ma sát trượt; tính được lực ma sát trượt trên mặt phẳng ngang và mặt phẳng nghiêng.',
     'vận dụng', 'application',
     '["Xác định đúng chiều lực ma sát ngược chiều chuyển động tương đối", "Tính chính xác áp lực N (lưu ý N = mg·cosα trên mặt nghiêng và khi lực kéo xiên)", "Áp dụng F_ms = μ·N kết hợp định luật 2 Newton"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 18'),
    (v_curr_id, v_t_moment_luc, 'OBJ-VL10-B21-01',
     'Xác định được cánh tay đòn và vận dụng quy tắc moment lực để giải bài toán cân bằng vật rắn có trục quay cố định.',
     'vận dụng', 'application',
     '["Xác định đúng khoảng cách vuông góc d từ trục quay đến giá của lực", "Tính được moment lực M = F·d (đơn vị N·m)", "Áp dụng ∑M_thuận = ∑M_ngược tìm lực cân bằng"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 21'),
    (v_curr_id, v_t_cong_co_hoc, 'OBJ-VL10-B23-01',
     'Tính được công cơ học của lực không đổi và xác định dấu của công theo góc hợp bởi lực và độ dịch chuyển.',
     'tính toán', 'application',
     '["Nhận biết góc α giữa vectơ lực và vectơ độ dịch chuyển", "Phân biệt công phát động (α < 90°), công cản (α > 90°) và lực vuông góc không sinh công", "Tính đúng đơn vị Jun (J)"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 23'),
    (v_curr_id, v_t_dong_the_nang, 'OBJ-VL10-B25-01',
     'Tính được động năng, thế năng trọng trường và vận dụng định lí động năng liên hệ với công ngoại lực.',
     'vận dụng', 'application',
     '["Tính đúng Wđ = 1/2 mv² và Wt = mgh theo mốc thế năng đã chọn", "Áp dụng A_ngoại lực = Wđ2 - Wđ1"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 25'),
    (v_curr_id, v_t_bao_toan_co_nang, 'OBJ-VL10-B26-01',
     'Vận dụng định luật bảo toàn cơ năng để tìm vận tốc và độ cao cực đại trong bài toán chuyển động dưới tác dụng của trọng lực.',
     'vận dụng', 'high_application',
     '["Kiểm tra điều kiện hệ chỉ chịu tác dụng của lực thế (trọng lực)", "Thiết lập đúng Wđ1 + Wt1 = Wđ2 + Wt2", "Tính được độ biến thiên cơ năng bằng công lực ma sát khi có ma sát"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 26'),
    (v_curr_id, v_t_dong_luong, 'OBJ-VL10-B28-01',
     'Tính được vectơ động lượng và liên hệ xung lượng của lực với độ biến thiên động lượng.',
     'tính toán', 'application',
     '["Tính đúng độ lớn p = m·v (kg·m/s) và xác định hướng cùng hướng vận tốc", "Áp dụng F·Δt = p2 - p1 dưới dạng vectơ"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 28'),
    (v_curr_id, v_t_bao_toan_dl, 'OBJ-VL10-B29-01',
     'Nhận biết hệ kín và vận dụng định luật bảo toàn động lượng giải bài toán va chạm mềm và chuyển động phản lực.',
     'vận dụng', 'high_application',
     '["Kiểm tra điều kiện hệ kín hoặc hệ cô lập theo một phương", "Viết đúng phương trình vectơ p_trước = p_sau và chiếu theo chiều dương", "Tính được vận tốc sau va chạm mềm và xác định phần cơ năng hao hụt"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 29'),
    (v_curr_id, v_t_luc_huong_tam, 'OBJ-VL10-B32-01',
     'Xác định được lực đóng vai trò lực hướng tâm và tính được gia tốc, lực hướng tâm trong chuyển động tròn đều.',
     'vận dụng', 'application',
     '["Tính đúng a_ht = v²/r = ω²r và F_ht = m·a_ht", "Nhận diện đúng lực hướng tâm là hợp lực hướng vào tâm quỹ đạo chứ không phải lực riêng biệt"]'::jsonb,
     1, 'needs_review', 'SGK Vật lí 10 KNTT · Bài 32')
  on conflict (curriculum_id, code) do update
    set description = excluded.description, action_verb = excluded.action_verb,
        cognitive_level = excluded.cognitive_level, assessment_criteria = excluded.assessment_criteria;

  -- Sync concise array into knowledge_nodes.learning_objectives for fast tree browsing
  update public.knowledge_nodes kn
  set learning_objectives = coalesce(
    (select jsonb_agg(lo.description order by lo.sort_order)
     from public.learning_objectives lo
     where lo.knowledge_node_id = kn.id),
    '[]'::jsonb
  )
  where kn.curriculum_id = v_curr_id;

  -- 6. Seed Key Physics Concepts & Node Mappings
  insert into public.knowledge_concepts (curriculum_id, code, name, concept_category, summary, formula_latex, units, verification_status, source_reference)
  values
    (v_curr_id, 'CON-VL10-DISP', 'Độ dịch chuyển', 'physical_quantity', 'Đại lượng vectơ nối từ vị trí đầu đến vị trí cuối của chuyển động.', '\vec{d} = \vec{x}_2 - \vec{x}_1', 'm', 'needs_review', 'Bài 4'),
    (v_curr_id, 'CON-VL10-VEL', 'Vận tốc trung bình', 'physical_quantity', 'Thương số giữa độ dịch chuyển và khoảng thời gian thực hiện độ dịch chuyển đó.', '\vec{v} = \frac{\vec{d}}{\Delta t}', 'm/s', 'needs_review', 'Bài 5'),
    (v_curr_id, 'CON-VL10-ACC', 'Gia tốc', 'physical_quantity', 'Đại lượng vectơ đặc trưng cho độ biến thiên nhanh hay chậm của vận tốc theo thời gian.', '\vec{a} = \frac{\Delta \vec{v}}{\Delta t}', 'm/s^2', 'needs_review', 'Bài 8'),
    (v_curr_id, 'CON-VL10-TBDD', 'Phương trình chuyển động thẳng biến đổi đều', 'mathematical_relationship', 'Hệ phương trình liên hệ giữa vận tốc, gia tốc, thời gian và độ dịch chuyển khi gia tốc không đổi.', 'v = v_0 + at;\; d = v_0t + \frac{1}{2}at^2;\; v^2 - v_0^2 = 2ad', 'm, m/s, m/s^2, s', 'needs_review', 'Bài 9'),
    (v_curr_id, 'CON-VL10-FREEFALL', 'Gia tốc rơi tự do', 'physical_quantity', 'Gia tốc không đổi hướng thẳng đứng xuống dưới của vật chỉ chịu tác dụng của trọng lực.', 'g \approx 9{,}8\;\text{m/s}^2', 'm/s^2', 'needs_review', 'Bài 10'),
    (v_curr_id, 'CON-VL10-FNET', 'Tổng hợp lực đồng quy', 'mathematical_relationship', 'Quy tắc hình bình hành tìm hợp lực của hai lực đồng quy hợp nhau góc alpha.', 'F = \sqrt{F_1^2 + F_2^2 + 2F_1F_2\cos\alpha}', 'N', 'needs_review', 'Bài 13'),
    (v_curr_id, 'CON-VL10-N2', 'Định luật 2 Newton', 'law_principle', 'Gia tốc của vật cùng hướng với hợp lực tác dụng lên vật, tỉ lệ thuận với hợp lực và tỉ lệ nghịch với khối lượng.', '\vec{a} = \frac{\vec{F}_{hl}}{m} \Leftrightarrow \vec{F}_{hl} = m\vec{a}', 'N, kg, m/s^2', 'needs_review', 'Bài 15'),
    (v_curr_id, 'CON-VL10-FRIC', 'Lực ma sát trượt', 'mathematical_relationship', 'Lực cản xuất hiện ở mặt tiếp xúc khi vật trượt trên bề mặt khác, tỉ lệ với áp lực vuông góc.', 'F_{ms} = \mu N', 'N', 'needs_review', 'Bài 18'),
    (v_curr_id, 'CON-VL10-MOMENT', 'Moment lực', 'physical_quantity', 'Đại lượng đặc trưng cho tác dụng làm quay của lực đối với trục quay.', 'M = F \cdot d', 'N\cdot m', 'needs_review', 'Bài 21'),
    (v_curr_id, 'CON-VL10-WORK', 'Công cơ học', 'mathematical_relationship', 'Công thực hiện bởi lực không đổi F khi điểm đặt dịch chuyển đoạn d hợp góc alpha.', 'A = F \cdot d \cdot \cos\alpha', 'J', 'needs_review', 'Bài 23'),
    (v_curr_id, 'CON-VL10-POWER', 'Công suất', 'physical_quantity', 'Đại lượng đo tốc độ thực hiện công trong một đơn vị thời gian.', '\mathcal{P} = \frac{A}{t} = F \cdot v', 'W', 'needs_review', 'Bài 24'),
    (v_curr_id, 'CON-VL10-KE', 'Động năng', 'physical_quantity', 'Năng lượng vật có được do chuyển động.', 'W_đ = \frac{1}{2}mv^2', 'J', 'needs_review', 'Bài 25'),
    (v_curr_id, 'CON-VL10-PE', 'Thế năng trọng trường', 'physical_quantity', 'Năng lượng tương tác giữa vật và Trái Đất phụ thuộc vào độ cao so với mốc thế năng.', 'W_t = mgh', 'J', 'needs_review', 'Bài 25'),
    (v_curr_id, 'CON-VL10-ME', 'Định luật bảo toàn cơ năng', 'law_principle', 'Khi vật chỉ chịu tác dụng của lực thế, tổng động năng và thế năng của vật không đổi.', 'W = W_đ + W_t = \text{const}', 'J', 'needs_review', 'Bài 26'),
    (v_curr_id, 'CON-VL10-MOMENTUM', 'Động lượng và Bảo toàn động lượng', 'law_principle', 'Động lượng của một hệ kín được bảo toàn cả về hướng và độ lớn.', '\vec{p} = m\vec{v};\; \sum \vec{p}_{\text{trước}} = \sum \vec{p}_{\text{sau}}', 'kg\cdot m/s', 'needs_review', 'Bài 28–29'),
    (v_curr_id, 'CON-VL10-CENTRIPETAL', 'Lực hướng tâm', 'law_principle', 'Hợp lực hướng vào tâm quỹ đạo tròn gây ra gia tốc hướng tâm cho vật.', 'F_{ht} = m\frac{v^2}{r} = m\omega^2 r', 'N', 'needs_review', 'Bài 32')
  on conflict (curriculum_id, code) do update
    set name = excluded.name, summary = excluded.summary, formula_latex = excluded.formula_latex, units = excluded.units;

  select id into v_c_d from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-DISP';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-DISP'; end if;
  select id into v_c_v from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-VEL';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-VEL'; end if;
  select id into v_c_a from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-ACC';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-ACC'; end if;
  select id into v_c_tbdd from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-TBDD';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-TBDD'; end if;
  select id into v_c_g from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-FREEFALL';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-FREEFALL'; end if;
  select id into v_c_f_net from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-FNET';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-FNET'; end if;
  select id into v_c_n2 from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-N2';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-N2'; end if;
  select id into v_c_f_ms from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-FRIC';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-FRIC'; end if;
  select id into v_c_m_moment from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-MOMENT';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-MOMENT'; end if;
  select id into v_c_work from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-WORK';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-WORK'; end if;
  select id into v_c_power from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-POWER';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-POWER'; end if;
  select id into v_c_ke from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-KE';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-KE'; end if;
  select id into v_c_pe from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-PE';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-PE'; end if;
  select id into v_c_me from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-ME';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-ME'; end if;
  select id into v_c_momentum from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-MOMENTUM';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-MOMENTUM'; end if;
  select id into v_c_f_ht from public.knowledge_concepts where curriculum_id = v_curr_id and code = 'CON-VL10-CENTRIPETAL';
  if not found then raise exception 'Migration 005: missing concept CON-VL10-CENTRIPETAL'; end if;

  insert into public.knowledge_node_concepts (knowledge_node_id, concept_id, relation_role)
  values
    (v_t_do_dich_chuyen, v_c_d, 'primary'),
    (v_t_toc_do_van_toc, v_c_v, 'primary'),
    (v_t_toc_do_van_toc, v_c_d, 'supporting'),
    (v_t_gia_toc, v_c_a, 'primary'),
    (v_t_cd_tbdd, v_c_tbdd, 'primary'),
    (v_t_cd_tbdd, v_c_a, 'supporting'),
    (v_t_roi_tu_do, v_c_g, 'primary'),
    (v_t_roi_tu_do, v_c_tbdd, 'supporting'),
    (v_t_tong_hop_luc, v_c_f_net, 'primary'),
    (v_t_dl2_newton, v_c_n2, 'primary'),
    (v_t_dl2_newton, v_c_f_net, 'supporting'),
    (v_t_dl2_newton, v_c_a, 'supporting'),
    (v_t_ma_sat, v_c_f_ms, 'primary'),
    (v_t_ma_sat, v_c_n2, 'supporting'),
    (v_t_moment_luc, v_c_m_moment, 'primary'),
    (v_t_cong_co_hoc, v_c_work, 'primary'),
    (v_l24, v_c_power, 'primary'),
    (v_t_dong_the_nang, v_c_ke, 'primary'),
    (v_t_dong_the_nang, v_c_pe, 'primary'),
    (v_t_bao_toan_co_nang, v_c_me, 'primary'),
    (v_t_dong_luong, v_c_momentum, 'primary'),
    (v_t_bao_toan_dl, v_c_momentum, 'primary'),
    (v_t_luc_huong_tam, v_c_f_ht, 'primary')
  on conflict (knowledge_node_id, concept_id) do nothing;

  -- 7. Seed Physics Skills & Node Mappings
  insert into public.knowledge_skills (curriculum_id, code, name, skill_category, description, assessment_criteria, verification_status)
  values
    (v_curr_id, 'SKL-VL10-UNIT', 'Quy đổi đơn vị chuẩn SI', 'unit_conversion',
     'Chuyển đổi chính xác km/h ↔ m/s, cm ↔ m, g ↔ kg, phút/giờ ↔ giây và độ ↔ radian.',
     '["Nhân/chia đúng hệ số 3,6 giữa m/s và km/h", "Đồng bộ toàn bộ đại lượng về hệ SI trước khi thay số"]'::jsonb, 'needs_review'),
    (v_curr_id, 'SKL-VL10-GRAPH', 'Đọc và khai thác đồ thị chuyển động', 'graph_interpretation',
     'Khai thác độ dốc và diện tích hình phẳng từ đồ thị d-t và v-t.',
     '["Đọc đúng tọa độ điểm đặc biệt trên hai trục", "Tính được độ dốc Δy/Δx hoặc diện tích dưới đường cong"]'::jsonb, 'needs_review'),
    (v_curr_id, 'SKL-VL10-FORMULA', 'Lựa chọn và biến đổi công thức vật lí', 'formula_application',
     'Xác định đại lượng đã cho – cần tìm và biến đổi đúng biểu thức đại số trước khi tính toán.',
     '["Viết đúng công thức gốc", "Biến đổi ẩn số chính xác không nhầm dấu"]'::jsonb, 'needs_review'),
    (v_curr_id, 'SKL-VL10-VECTOR', 'Phân tích vectơ và chiếu lên hệ trục tọa độ', 'problem_solving',
     'Biểu diễn lực/vận tốc/động lượng dưới dạng vectơ và chiếu lên hai trục Ox, Oy.',
     '["Vẽ đúng chiều các vectơ vật lí", "Xác định đúng hàm sin/cos khi chiếu"]'::jsonb, 'needs_review'),
    (v_curr_id, 'SKL-VL10-EXP', 'Xử lí số liệu thí nghiệm và tính sai số', 'experimental_reasoning',
     'Xác định sai số tuyệt đối, sai số tỉ đối và đánh giá độ chính xác phép đo.',
     '["Loại bỏ sai số thô trước khi tính trung bình", "Làm tròn đúng sai số đến 1 hoặc 2 chữ số có nghĩa"]'::jsonb, 'needs_review'),
    (v_curr_id, 'SKL-VL10-CONS', 'Phân tích hệ và áp dụng định luật bảo toàn', 'conceptual_analysis',
     'Kiểm tra điều kiện áp dụng định luật bảo toàn cơ năng hoặc bảo toàn động lượng.',
     '["Xác định đúng lực bảo toàn hoặc hệ kín", "Thiết lập chính xác trạng thái đầu và trạng thái cuối"]'::jsonb, 'needs_review')
  on conflict (curriculum_id, code) do update
    set name = excluded.name, description = excluded.description, assessment_criteria = excluded.assessment_criteria;

  select id into v_s_unit from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-UNIT';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-UNIT'; end if;
  select id into v_s_graph from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-GRAPH';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-GRAPH'; end if;
  select id into v_s_formula from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-FORMULA';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-FORMULA'; end if;
  select id into v_s_vector from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-VECTOR';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-VECTOR'; end if;
  select id into v_s_exp from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-EXP';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-EXP'; end if;
  select id into v_s_conservation from public.knowledge_skills where curriculum_id = v_curr_id and code = 'SKL-VL10-CONS';
  if not found then raise exception 'Migration 005: missing skill SKL-VL10-CONS'; end if;

  insert into public.knowledge_node_skills (knowledge_node_id, skill_id)
  values
    (v_t_sai_so, v_s_exp),
    (v_t_toc_do_van_toc, v_s_unit),
    (v_t_toc_do_van_toc, v_s_formula),
    (v_t_do_thi_dt, v_s_graph),
    (v_t_cd_tbdd, v_s_formula),
    (v_t_cd_tbdd, v_s_graph),
    (v_t_cd_nem, v_s_vector),
    (v_t_tong_hop_luc, v_s_vector),
    (v_t_dl2_newton, v_s_vector),
    (v_t_dl2_newton, v_s_formula),
    (v_t_ma_sat, v_s_vector),
    (v_t_cong_co_hoc, v_s_formula),
    (v_t_bao_toan_co_nang, v_s_conservation),
    (v_t_bao_toan_dl, v_s_conservation),
    (v_t_bao_toan_dl, v_s_vector),
    (v_t_luc_huong_tam, v_s_vector),
    (v_t_luc_huong_tam, v_s_unit)
  on conflict (knowledge_node_id, skill_id) do nothing;

  -- Sync key_concepts & required_skills jsonb summaries on knowledge_nodes for fast tree reads
  update public.knowledge_nodes kn
  set
    key_concepts = coalesce(
      (select jsonb_agg(jsonb_build_object(
        'code', kc.code, 'name', kc.name, 'category', kc.concept_category,
        'formula_latex', kc.formula_latex, 'units', kc.units
      ) order by kc.code)
       from public.knowledge_node_concepts knc
       join public.knowledge_concepts kc on kc.id = knc.concept_id
       where knc.knowledge_node_id = kn.id),
      '[]'::jsonb
    ),
    required_skills = coalesce(
      (select jsonb_agg(jsonb_build_object(
        'code', ks.code, 'name', ks.name, 'category', ks.skill_category
      ) order by ks.code)
       from public.knowledge_node_skills kns
       join public.knowledge_skills ks on ks.id = kns.skill_id
       where kns.knowledge_node_id = kn.id),
      '[]'::jsonb
    )
  where kn.curriculum_id = v_curr_id;

  -- 8. Seed Verified Acyclic Conceptual Prerequisites (non-linear DAG across chapters)
  insert into public.knowledge_prerequisites (
    curriculum_id, knowledge_node_id, prerequisite_node_id, dependency_type, rationale
  )
  values
    (v_curr_id, v_t_toc_do_van_toc, v_t_do_dich_chuyen, 'required', 'Cần hiểu độ dịch chuyển (vectơ) để tính đúng vận tốc trung bình.'),
    (v_curr_id, v_t_do_thi_dt, v_t_toc_do_van_toc, 'required', 'Độ dốc đồ thị d-t biểu diễn trực tiếp vận tốc của vật.'),
    (v_curr_id, v_t_gia_toc, v_t_toc_do_van_toc, 'required', 'Gia tốc đo độ biến thiên của vectơ vận tốc theo thời gian.'),
    (v_curr_id, v_t_cd_tbdd, v_t_gia_toc, 'required', 'Chuyển động thẳng biến đổi đều sử dụng gia tốc không đổi.'),
    (v_curr_id, v_t_roi_tu_do, v_t_cd_tbdd, 'required', 'Sự rơi tự do là trường hợp đặc biệt của chuyển động thẳng nhanh dần đều không vận tốc đầu.'),
    (v_curr_id, v_t_cd_nem, v_t_cd_tbdd, 'required', 'Chuyển động ném phân tích theo thành phần thẳng đều Ox và biến đổi đều Oy.'),
    (v_curr_id, v_t_cd_nem, v_t_roi_tu_do, 'recommended', 'Thành phần rơi theo phương thẳng đứng tương đồng với sự rơi tự do.'),
    (v_curr_id, v_t_dl2_newton, v_t_tong_hop_luc, 'required', 'Cần xác định được hợp lực ∑F trước khi áp dụng định luật 2 Newton.'),
    (v_curr_id, v_t_dl2_newton, v_t_gia_toc, 'required', 'Định luật 2 Newton liên hệ trực tiếp hợp lực với gia tốc chuyển động.'),
    (v_curr_id, v_t_ma_sat, v_t_dl2_newton, 'required', 'Giải bài toán có ma sát đòi hỏi chiếu phương trình định luật 2 Newton tìm áp lực N và gia tốc a.'),
    (v_curr_id, v_t_moment_luc, v_t_tong_hop_luc, 'required', 'Cân bằng vật rắn tổng quát kết hợp cân bằng lực và quy tắc moment.'),
    (v_curr_id, v_t_cong_co_hoc, v_t_do_dich_chuyen, 'required', 'Công cơ học phụ thuộc tích vô hướng của lực và độ dịch chuyển.'),
    (v_curr_id, v_t_dong_the_nang, v_t_cong_co_hoc, 'required', 'Định lí động năng liên hệ trực tiếp công ngoại lực với độ biến thiên động năng.'),
    (v_curr_id, v_t_bao_toan_co_nang, v_t_dong_the_nang, 'required', 'Cơ năng là tổng động năng và thế năng của vật.'),
    (v_curr_id, v_t_dong_luong, v_t_toc_do_van_toc, 'required', 'Vectơ động lượng p = m·v cùng hướng với vectơ vận tốc.'),
    (v_curr_id, v_t_bao_toan_dl, v_t_dong_luong, 'required', 'Cần nắm khái niệm động lượng và xung lượng để thiết lập phương trình bảo toàn cho hệ kín.'),
    (v_curr_id, v_t_luc_huong_tam, v_l31, 'required', 'Cần hiểu tốc độ góc ω và tốc độ dài v trong chuyển động tròn đều.'),
    (v_curr_id, v_t_luc_huong_tam, v_t_dl2_newton, 'required', 'Lực hướng tâm là hợp lực gây ra gia tốc hướng tâm theo định luật 2 Newton.')
  on conflict (knowledge_node_id, prerequisite_node_id) do nothing;

  -- Mirror prerequisite IDs array into knowledge_nodes.prerequisite_node_ids for tree preview parity
  update public.knowledge_nodes kn
  set prerequisite_node_ids = coalesce(
    (select array_agg(kp.prerequisite_node_id order by kp.created_at)
     from public.knowledge_prerequisites kp
     where kp.knowledge_node_id = kn.id),
    '{}'::uuid[]
  )
  where kn.curriculum_id = v_curr_id;
end $$;
