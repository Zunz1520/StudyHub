-- =============================================================================
-- StudyHub 2.0 - Student Learning Core (Subject System, Scoped Notes & Physics 10 Lessons)
-- Migration: 016_student_learning_core.sql
--
-- Non-destructive additive migration extending migrations 001-015:
--   1. Adds optional `thumbnail_url` on `public.curricula`.
--   2. Extends `public.lesson_notes` to support scoped personal notes
--      (`subject`, `chapter`, `lesson`) with strict `auth.uid() = user_id` RLS.
--   3. Seeds idempotent self-authored curricula, chapters, lessons, and published
--      interactive `lesson_sections` across all 6 core subjects:
--      Toán học, Vật lý (Physics 10 GDPT 2018 - Kết nối tri thức), Hóa học,
--      Sinh học, Tin học, Tiếng Anh.
-- =============================================================================

-- 1. Extend public.curricula non-destructively
alter table public.curricula
  add column if not exists thumbnail_url text;

-- 2. Extend public.lesson_notes to support subject / chapter / lesson scope
alter table public.lesson_notes
  add column if not exists curriculum_id uuid references public.curricula(id) on delete cascade,
  add column if not exists chapter_node_id uuid references public.knowledge_nodes(id) on delete cascade,
  add column if not exists note_scope text not null default 'lesson';

alter table public.lesson_notes
  drop constraint if exists lesson_notes_note_scope_check;
alter table public.lesson_notes
  add constraint lesson_notes_note_scope_check check (
    note_scope in ('subject', 'chapter', 'lesson')
  );

alter table public.lesson_notes
  drop constraint if exists lesson_notes_target_check;
alter table public.lesson_notes
  add constraint lesson_notes_target_check check (
    lesson_id is not null
    or knowledge_node_id is not null
    or chapter_node_id is not null
    or curriculum_id is not null
  );

create index if not exists idx_lesson_notes_user_scope
  on public.lesson_notes (user_id, curriculum_id, note_scope, updated_at desc);

alter table public.lesson_notes enable row level security;

drop policy if exists "Students can manage only their own lesson notes" on public.lesson_notes;
create policy "Students can manage only their own lesson notes"
  on public.lesson_notes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Seed 6 Core Subjects + Physics 10 KNTT Published Lessons & Starter Curricula
do $$
declare
  v_curr_phys uuid;
  v_curr_math uuid;
  v_curr_chem uuid;
  v_curr_bio  uuid;
  v_curr_inf  uuid;
  v_curr_eng  uuid;

  -- Physics 10 nodes
  v_phys_ch1 uuid; v_phys_ch2 uuid;
  v_phys_b01 uuid; v_phys_b03 uuid; v_phys_b04 uuid; v_phys_b05 uuid; v_phys_b08 uuid; v_phys_b09 uuid;
  v_les_id uuid;

  -- Starter subject nodes
  v_ch_id uuid;
  v_kn_id uuid;
begin
  -- ---------------------------------------------------------------------------
  -- A. Ensure Physics 10 KNTT curriculum has thumbnail & clean published lessons
  -- ---------------------------------------------------------------------------
  select id into v_curr_phys
  from public.curricula
  where code = 'GDPT2018-THPT-L10-VATLY-KNTT'
  limit 1;

  if v_curr_phys is not null then
    update public.curricula
    set thumbnail_url = coalesce(thumbnail_url, '/assets/subjects/physics.jpg'),
        is_active = true
    where id = v_curr_phys;

    select id into v_phys_ch1 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-CH1';
    select id into v_phys_ch2 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-CH2';

    select id into v_phys_b01 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B01';
    select id into v_phys_b03 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B03';
    select id into v_phys_b04 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B04';
    select id into v_phys_b05 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B05';
    select id into v_phys_b08 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B08';
    select id into v_phys_b09 from public.knowledge_nodes where curriculum_id = v_curr_phys and code = 'VL10-B09';

    -- Bài 1. Làm quen với Vật lí
    if v_phys_b01 is not null then
      insert into public.lessons (
        curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
        learning_objectives, estimated_minutes, difficulty_level, status,
        current_version, published_version, published_at
      )
      values (
        v_curr_phys, v_phys_ch1, v_phys_b01,
        'bai-1-lam-quen-voi-vat-li',
        'Bài 1. Làm quen với Vật lí',
        'Tìm hiểu đối tượng nghiên cứu của Vật lí, tiến trình phương pháp thực nghiệm và mô hình hóa trong khoa học tự nhiên.',
        '["Nêu được đối tượng nghiên cứu của Vật lí và mục tiêu môn học theo GDPT 2018", "Trình bày được các bước của phương pháp thực nghiệm", "Giải thích được vai trò của mô hình vật lí trong học tập"]'::jsonb,
        20, 1, 'published', 1, 1, timezone('utc', now())
      )
      on conflict (knowledge_node_id) do update
        set status = 'published',
            published_version = coalesce(public.lessons.published_version, 1),
            published_at = coalesce(public.lessons.published_at, timezone('utc', now()))
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'vl10-b1-intro', 'Đối tượng và mục tiêu nghiên cứu của Vật lí', 'TEXT', 1,
         '{"heading":"Vật lí học nghiên cứu điều gì?","paragraphs":["Vật lí là ngành khoa học tự nhiên nghiên cứu các dạng vận động tổng quát của vật chất và năng lượng, từ cấp độ vi mô (hạt cơ bản, nguyên tử) đến vĩ mô (hệ Mặt Trời, vũ trụ).","Trong chương trình THPT, học sinh tiếp cận cơ học, nhiệt học, điện từ học, quang học và vật lí hiện đại gắn với công nghệ thực tiễn."],"bullets":["Khám phá quy luật tự nhiên qua quan sát và thí nghiệm","Hình thành tư duy mô hình hóa và phân tích định lượng","Vận dụng kiến thức giải thích hiện tượng và thiết kế giải pháp kĩ thuật"],"note":"Mọi định luật vật lí đều cần được kiểm chứng bằng thí nghiệm thực tế."}'::jsonb,
         true, 'published', 150),
        (v_les_id, 'vl10-b1-img', 'Sơ đồ trực quan phương pháp nghiên cứu', 'IMAGE', 2,
         '{"url":"/assets/subjects/physics.jpg","alt":"Minh họa chuyển động cơ học, lực và quang học trong Vật lí","caption":"Các lĩnh vực cốt lõi: dao động, chuyển động ném, tương tác lực và truyền ánh sáng.","aspectRatio":"16:9"}'::jsonb,
         true, 'published', 90),
        (v_les_id, 'vl10-b1-callout', 'Lưu ý phương pháp thực nghiệm', 'CALLOUT', 3,
         '{"variant":"key_point","title":"5 bước tiến trình thực nghiệm","body":"Khi nghiên cứu một hiện tượng vật lí, nhà khoa học luôn đi từ quan sát thực tế đến kiểm chứng bằng số liệu đo đạc.","bullets":["1. Quan sát hiện tượng và đặt vấn đề","2. Đề xuất giả thuyết khoa học","3. Thiết kế và tiến hành thí nghiệm kiểm tra","4. Xử lí số liệu và rút ra kết luận","5. Đối chiếu lại giả thuyết ban đầu"]}'::jsonb,
         true, 'published', 120),
        (v_les_id, 'vl10-b1-quiz', 'Kiểm tra nhanh nhận thức', 'INTERACTIVE', 4,
         '{"widgetType":"quick_check","instructions":"Chọn đáp án đúng nhất cho các câu hỏi dưới đây.","quickCheck":[{"id":"vl10-b1-q1","questionType":"multiple_choice","prompt":"Bước nào giúp kiểm chứng tính đúng đắn của giả thuyết vật lí?","options":[{"id":"A","label":"A","text":"Chỉ suy luận thuần túy không cần đo đạc"},{"id":"B","label":"B","text":"Thiết kế và tiến hành thí nghiệm kiểm tra"},{"id":"C","label":"C","text":"Bỏ qua các sai số đo"},{"id":"D","label":"D","text":"Ghi nhớ kết luận có sẵn"}],"correctAnswer":"B","explanation":"Phương pháp thực nghiệm lấy thí nghiệm làm tiêu chuẩn kiểm tra giả thuyết."}]}'::jsonb,
         true, 'published', 120),
        (v_les_id, 'vl10-b1-sum', 'Tổng kết kiến thức Bài 1', 'SUMMARY', 5,
         '{"heading":"Trọng tâm cần ghi nhớ","keyTakeaways":["Đối tượng của Vật lí là các dạng vận động của vật chất và năng lượng.","Phương pháp thực nghiệm và phương pháp mô hình là hai công cụ nền tảng.","Cần kết hợp quan sát, lập luận toán học và đo lường thực nghiệm."],"nextFocus":"Bài 3: Thực hành tính sai số trong phép đo và cách ghi kết quả đo chuẩn."}'::jsonb,
         true, 'published', 90)
      on conflict (lesson_id, section_key) do nothing;
    end if;

    -- Bài 4. Độ dịch chuyển và quãng đường đi được
    if v_phys_b04 is not null then
      insert into public.lessons (
        curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
        learning_objectives, estimated_minutes, difficulty_level, status,
        current_version, published_version, published_at
      )
      values (
        v_curr_phys, v_phys_ch2, v_phys_b04,
        'bai-4-do-dich-chuyen-va-quang-duong',
        'Bài 4. Độ dịch chuyển và quãng đường đi được',
        'Phân biệt đại lượng vô hướng quãng đường đi được và đại lượng vectơ độ dịch chuyển khi vật chuyển động thẳng hoặc đổi chiều.',
        '["Phân biệt được quãng đường đi được s và độ dịch chuyển d","Biểu diễn được vectơ độ dịch chuyển trên trục tọa độ","Tính được độ lớn độ dịch chuyển tổng hợp trong các bài toán cơ bản"]'::jsonb,
        25, 2, 'published', 1, 1, timezone('utc', now())
      )
      on conflict (knowledge_node_id) do update
        set status = 'published',
            published_version = coalesce(public.lessons.published_version, 1),
            published_at = coalesce(public.lessons.published_at, timezone('utc', now()))
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'vl10-b4-text', 'Khái niệm quãng đường và độ dịch chuyển', 'TEXT', 1,
         '{"heading":"Vì sao cần khái niệm độ dịch chuyển?","paragraphs":["Quãng đường đi được s cho biết tổng độ dài quỹ đạo mà vật đã đi qua, luôn là số không âm và không cho biết hướng chuyển động.","Độ dịch chuyển là một đại lượng vectơ có gốc tại vị trí đầu, ngọn tại vị trí cuối của chuyển động, cho biết đồng thời độ dài đoạn nối thẳng và hướng thay đổi vị trí."],"bullets":["Quãng đường s là đại lượng vô hướng (s >= 0)","Độ dịch chuyển d là đại lượng vectơ","Trên một đường thẳng không đổi chiều, độ lớn độ dịch chuyển bằng quãng đường đi được"]}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b4-formula', 'Biểu thức tọa độ và độ dịch chuyển trên trục Ox', 'FORMULA', 2,
         '{"title":"Độ dịch chuyển đại số trên trục Ox","latex":"d = x_2 - x_1","description":"Trên một trục thẳng Ox xác định chiều dương, độ dịch chuyển có giá trị đại số bằng hiệu tọa độ cuối trừ tọa độ đầu.","siUnit":"m (mét)","variables":[{"symbol":"d","name":"Độ dịch chuyển","unit":"m","description":"Có thể dương, âm hoặc bằng 0 tùy chiều chuyển động"},{"symbol":"x_1","name":"Tọa độ ban đầu","unit":"m"},{"symbol":"x_2","name":"Tọa độ lúc sau","unit":"m"}],"usageExample":{"problem":"Một người đi từ điểm có tọa độ x1 = 2 m đến x2 = 10 m, rồi quay lại x3 = 4 m. Tính quãng đường và độ dịch chuyển.","solutionSteps":["Quãng đường s = |10 - 2| + |4 - 10| = 8 + 6 = 14 m","Độ dịch chuyển d = x3 - x1 = 4 - 2 = +2 m"],"result":"s = 14 m; d = 2 m theo chiều dương Ox"}}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b4-example', 'Ví dụ tổng hợp độ dịch chuyển vuông góc', 'EXAMPLE', 3,
         '{"problemTitle":"Chuyển động hai đoạn vuông góc","problemStatement":"Một học sinh đi bộ 300 m về hướng Đông, sau đó rẽ trái đi tiếp 400 m về hướng Bắc. Xác định quãng đường đi được và độ lớn độ dịch chuyển.","givenData":["Đoạn 1: d1 = 300 m (hướng Đông)","Đoạn 2: d2 = 400 m (hướng Bắc)","Hai hướng Đông và Bắc vuông góc nhau"],"steps":[{"stepNumber":1,"title":"Tính quãng đường đi được","expression":"s = s_1 + s_2 = 300 + 400","explanation":"Quãng đường bằng tổng độ dài hai đoạn đường đã đi."},{"stepNumber":2,"title":"Tính độ lớn độ dịch chuyển","expression":"d = \\sqrt{d_1^2 + d_2^2} = \\sqrt{300^2 + 400^2} = 500\\text{ m}","explanation":"Hai vectơ thành phần vuông góc nên độ lớn hợp vectơ tính theo định lí Pythagore."}],"finalAnswer":"Quãng đường s = 700 m; độ lớn độ dịch chuyển d = 500 m.","commonMistake":"Nhầm lẫn giữa tổng độ dài quỹ đạo (700 m) và độ lớn đoạn nối điểm đầu - điểm cuối (500 m)."}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b4-callout', 'Ghi chú tránh nhầm dấu độ dịch chuyển', 'CALLOUT', 4,
         '{"variant":"warning","title":"Khi nào độ dịch chuyển bằng 0?","body":"Nếu vật đi một vòng khép kín rồi quay trở về đúng vị trí xuất phát ban đầu, quãng đường s khác 0 nhưng độ dịch chuyển d = 0."}'::jsonb,
         true, 'published', 90),
        (v_les_id, 'vl10-b4-quiz', 'Câu hỏi luyện nhanh Bài 4', 'INTERACTIVE', 5,
         '{"widgetType":"quick_check","quickCheck":[{"id":"vl10-b4-q1","questionType":"multiple_choice","prompt":"Một vận động viên chạy hết đúng 1 vòng sân vận động dài 400 m và dừng lại ở vạch xuất phát. Độ dịch chuyển của vận động viên là:","options":[{"id":"A","label":"A","text":"400 m"},{"id":"B","label":"B","text":"200 m"},{"id":"C","label":"C","text":"0 m"},{"id":"D","label":"D","text":"800 m"}],"correctAnswer":"C","explanation":"Vị trí đầu và vị trí cuối trùng nhau nên vectơ độ dịch chuyển bằng 0."}]}'::jsonb,
         true, 'published', 120),
        (v_les_id, 'vl10-b4-summary', 'Tổng kết Bài 4', 'SUMMARY', 6,
         '{"heading":"Kiến thức cốt lõi","keyTakeaways":["s là đại lượng vô hướng luôn >= 0.","d là đại lượng vectơ nối từ vị trí đầu tới vị trí cuối.","Chỉ khi chuyển động thẳng không đổi chiều thì d = s."],"importantFormulas":[{"label":"Độ dịch chuyển trên trục Ox","latex":"d = x_2 - x_1"},{"label":"Hai độ dịch chuyển vuông góc","latex":"d = \\sqrt{d_1^2 + d_2^2}"}],"nextFocus":"Bài 5: Tốc độ và vận tốc."}'::jsonb,
         true, 'published', 90)
      on conflict (lesson_id, section_key) do nothing;
    end if;

    -- Bài 5. Tốc độ và vận tốc
    if v_phys_b05 is not null then
      insert into public.lessons (
        curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
        learning_objectives, estimated_minutes, difficulty_level, status,
        current_version, published_version, published_at
      )
      values (
        v_curr_phys, v_phys_ch2, v_phys_b05,
        'bai-5-toc-do-va-van-toc',
        'Bài 5. Tốc độ và vận tốc',
        'Phân biệt tốc độ trung bình, tốc độ tức thời với vận tốc trung bình, vận tốc tức thời và quy tắc cộng vận tốc.',
        '["Tính được tốc độ trung bình và vận tốc trung bình","Phân biệt được tốc độ (vô hướng) và vận tốc (vectơ)","Áp dụng được công thức cộng vận tốc cùng phương và vuông góc"]'::jsonb,
        25, 2, 'published', 1, 1, timezone('utc', now())
      )
      on conflict (knowledge_node_id) do update
        set status = 'published',
            published_version = coalesce(public.lessons.published_version, 1),
            published_at = coalesce(public.lessons.published_at, timezone('utc', now()))
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'vl10-b5-text', 'Phân biệt tốc độ và vận tốc', 'TEXT', 1,
         '{"heading":"Hai đại lượng đặc trưng cho sự nhanh chậm của chuyển động","paragraphs":["Tốc độ trung bình được xác định bằng thương số giữa quãng đường đi được và khoảng thời gian chuyển động. Đây là đại lượng vô hướng không âm.","Vận tốc trung bình được xác định bằng thương số giữa độ dịch chuyển và khoảng thời gian thực hiện độ dịch chuyển đó, mang thông tin về cả độ lớn lẫn hướng chuyển động."],"bullets":["Tốc độ tức thời là số chỉ trên tốc kế tại một thời điểm","Đổi đơn vị chuẩn: 1 m/s = 3,6 km/h"]}'::jsonb,
         true, 'published', 150),
        (v_les_id, 'vl10-b5-formula', 'Công thức tốc độ, vận tốc và cộng vận tốc', 'FORMULA', 2,
         '{"title":"Công thức vận tốc trung bình","latex":"v_{tb} = \\frac{d}{\\Delta t}, \\quad v_{13} = v_{12} + v_{23}","description":"Vận tốc tuyệt đối bằng tổng vectơ của vận tốc tương đối và vận tốc kéo theo.","siUnit":"m/s","variables":[{"symbol":"v_{tb}","name":"Vận tốc trung bình","unit":"m/s"},{"symbol":"d","name":"Độ dịch chuyển","unit":"m"},{"symbol":"\\Delta t","name":"Khoảng thời gian","unit":"s"}]}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b5-example', 'Ví dụ thuyền chạy xuôi và ngược dòng nước', 'EXAMPLE', 3,
         '{"problemTitle":"Tổng hợp vận tốc cùng phương","problemStatement":"Một ca nô có vận tốc đối với nước yên lặng là 12 m/s chạy xuôi dòng trên khúc sông có vận tốc dòng nước 2 m/s. Tính vận tốc của ca nô đối với bờ.","givenData":["v_{12} = 12 m/s (ca nô so với nước)","v_{23} = 2 m/s (nước so với bờ, cùng chiều)"],"steps":[{"stepNumber":1,"title":"Áp dụng cộng vận tốc cùng chiều","expression":"v_{13} = v_{12} + v_{23} = 12 + 2 = 14\\text{ m/s}","explanation":"Khi đi xuôi dòng, hai vectơ vận tốc cùng hướng nên cộng độ lớn."}],"finalAnswer":"Vận tốc ca nô đối với bờ là 14 m/s."}'::jsonb,
         true, 'published', 150),
        (v_les_id, 'vl10-b5-summary', 'Tổng kết Bài 5', 'SUMMARY', 4,
         '{"heading":"Ghi nhớ nhanh","keyTakeaways":["Tốc độ gắn với quãng đường s; vận tốc gắn với độ dịch chuyển d.","Luôn quy đổi km/h sang m/s bằng cách chia cho 3,6.","Công thức cộng vận tốc là phép cộng vectơ."],"nextFocus":"Bài 8 & Bài 9: Gia tốc và chuyển động thẳng biến đổi đều."}'::jsonb,
         true, 'published', 90)
      on conflict (lesson_id, section_key) do nothing;
    end if;

    -- Bài 8. Chuyển động biến đổi. Gia tốc
    if v_phys_b08 is not null then
      insert into public.lessons (
        curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
        learning_objectives, estimated_minutes, difficulty_level, status,
        current_version, published_version, published_at
      )
      values (
        v_curr_phys, v_phys_ch2, v_phys_b08,
        'bai-8-chuyen-dong-bien-doi-gia-toc',
        'Bài 8. Chuyển động biến đổi. Gia tốc',
        'Hiểu khái niệm gia tốc và quy tắc xác định chuyển động nhanh dần hay chậm dần dựa trên dấu của a và v.',
        '["Viết được công thức định nghĩa gia tốc và nêu ý nghĩa đơn vị m/s²","Phân biệt được chuyển động thẳng nhanh dần và chậm dần qua tích a·v"]'::jsonb,
        25, 3, 'published', 1, 1, timezone('utc', now())
      )
      on conflict (knowledge_node_id) do update
        set status = 'published',
            published_version = coalesce(public.lessons.published_version, 1),
            published_at = coalesce(public.lessons.published_at, timezone('utc', now()))
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'vl10-b8-text', 'Gia tốc đặc trưng cho điều gì?', 'TEXT', 1,
         '{"heading":"Khái niệm gia tốc","paragraphs":["Trong đời sống, vận tốc của xe cộ hiếm khi giữ nguyên mà thường tăng lên khi khởi hành hoặc giảm đi khi hãm phanh. Chuyển động có vận tốc thay đổi theo thời gian gọi là chuyển động biến đổi.","Gia tốc là đại lượng vectơ cho biết độ thay đổi của vận tốc trong một đơn vị thời gian."]}'::jsonb,
         true, 'published', 150),
        (v_les_id, 'vl10-b8-formula', 'Công thức tính gia tốc', 'FORMULA', 2,
         '{"title":"Gia tốc trung bình trong chuyển động thẳng","latex":"a = \\frac{\\Delta v}{\\Delta t} = \\frac{v - v_0}{t - t_0}","description":"Trong chuyển động thẳng, nếu a và v cùng dấu thì chuyển động nhanh dần; nếu a và v trái dấu thì chuyển động chậm dần.","siUnit":"m/s^2","variables":[{"symbol":"a","name":"Gia tốc","unit":"m/s^2"},{"symbol":"v_0","name":"Vận tốc ban đầu","unit":"m/s"},{"symbol":"v","name":"Vận tốc ở thời điểm t","unit":"m/s"},{"symbol":"\\Delta t","name":"Khoảng thời gian","unit":"s"}]}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b8-callout', 'Lưu ý dấu của gia tốc', 'CALLOUT', 3,
         '{"variant":"warning","title":"Gia tốc âm không nhất thiết là chuyển động chậm dần","body":"Nếu vật đang chuyển động theo chiều âm (v < 0) và gia tốc cũng âm (a < 0), tích a·v > 0 nên tốc độ vẫn đang tăng (nhanh dần theo chiều âm)."}'::jsonb,
         true, 'published', 100),
        (v_les_id, 'vl10-b8-summary', 'Tổng kết Bài 8', 'SUMMARY', 4,
         '{"heading":"Điểm cần nhớ","keyTakeaways":["a = (v - v0) / Δt, đơn vị m/s².","Nhanh dần khi a·v > 0; chậm dần khi a·v < 0."],"nextFocus":"Bài 9: Hệ phương trình chuyển động thẳng biến đổi đều."}'::jsonb,
         true, 'published', 90)
      on conflict (lesson_id, section_key) do nothing;
    end if;

    -- Bài 9. Chuyển động thẳng biến đổi đều
    if v_phys_b09 is not null then
      insert into public.lessons (
        curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
        learning_objectives, estimated_minutes, difficulty_level, status,
        current_version, published_version, published_at
      )
      values (
        v_curr_phys, v_phys_ch2, v_phys_b09,
        'bai-9-chuyen-dong-thang-bien-doi-deu',
        'Bài 9. Chuyển động thẳng biến đổi đều',
        'Thiết lập và vận dụng hệ phương trình vận tốc, độ dịch chuyển, công thức độc lập thời gian và đồ thị (v - t).',
        '["Vận dụng được các công thức v = v0 + at, d = v0t + 1/2 at² và v² - v0² = 2ad","Xác định được độ dịch chuyển từ diện tích hình phẳng dưới đồ thị v-t"]'::jsonb,
        30, 4, 'published', 1, 1, timezone('utc', now())
      )
      on conflict (knowledge_node_id) do update
        set status = 'published',
            published_version = coalesce(public.lessons.published_version, 1),
            published_at = coalesce(public.lessons.published_at, timezone('utc', now()))
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'vl10-b9-text', 'Chuyển động thẳng biến đổi đều và đồ thị v-t', 'TEXT', 1,
         '{"heading":"Đặc điểm chuyển động thẳng biến đổi đều","paragraphs":["Chuyển động thẳng biến đổi đều là chuyển động có quỹ đạo thẳng và gia tốc không đổi theo thời gian.","Trên đồ thị vận tốc - thời gian (v-t), đường biểu diễn là một đoạn thẳng có hệ số góc bằng gia tốc a, còn diện tích phần giới hạn giữa đường biểu diễn và trục thời gian bằng độ dịch chuyển d."]}'::jsonb,
         true, 'published', 160),
        (v_les_id, 'vl10-b9-formula', 'Bộ 3 công thức động học cốt lõi', 'FORMULA', 2,
         '{"title":"Các phương trình chuyển động thẳng biến đổi đều","latex":"v = v_0 + a t, \\quad d = v_0 t + \\frac{1}{2} a t^2, \\quad v^2 - v_0^2 = 2 a d","description":"Khi vật không đổi chiều chuyển động, độ lớn độ dịch chuyển d trùng với quãng đường s.","siUnit":"m, m/s, m/s^2","variables":[{"symbol":"v_0","name":"Vận tốc ban đầu","unit":"m/s"},{"symbol":"v","name":"Vận tốc tại thời điểm t","unit":"m/s"},{"symbol":"a","name":"Gia tốc không đổi","unit":"m/s^2"},{"symbol":"d","name":"Độ dịch chuyển","unit":"m"}]}'::jsonb,
         true, 'published', 200),
        (v_les_id, 'vl10-b9-example', 'Ví dụ tính quãng đường hãm phanh ô tô', 'EXAMPLE', 3,
         '{"problemTitle":"Bài toán phanh xe chuyển động chậm dần đều","problemStatement":"Một ô tô đang chạy với tốc độ 54 km/h thì người lái hãm phanh, xe chuyển động thẳng chậm dần đều với gia tốc có độ lớn 2,5 m/s² cho đến khi dừng hẳn. Tính quãng đường xe đi được kể từ lúc hãm phanh.","givenData":["v0 = 54 km/h = 15 m/s","v = 0 m/s (dừng hẳn)","a = -2,5 m/s² (chọn chiều dương là chiều chuyển động)"],"steps":[{"stepNumber":1,"title":"Quy đổi đơn vị về SI","expression":"v_0 = \\frac{54}{3,6} = 15\\text{ m/s}","explanation":"Đổi km/h sang m/s để đồng bộ đơn vị với gia tốc m/s²."},{"stepNumber":2,"title":"Dùng công thức độc lập thời gian","expression":"v^2 - v_0^2 = 2 a d \\Rightarrow d = \\frac{0 - 15^2}{2 \\cdot (-2,5)} = 45\\text{ m}","explanation":"Xe không đổi chiều nên quãng đường s = d = 45 m."}],"finalAnswer":"Quãng đường hãm phanh là 45 m."}'::jsonb,
         true, 'published', 180),
        (v_les_id, 'vl10-b9-quiz', 'Kiểm tra nhanh công thức Bài 9', 'INTERACTIVE', 4,
         '{"widgetType":"quick_check","quickCheck":[{"id":"vl10-b9-q1","questionType":"multiple_choice","prompt":"Một vật bắt đầu chuyển động thẳng nhanh dần đều từ trạng thái đứng yên (v0 = 0) với gia tốc 2 m/s². Sau 4 s, vận tốc của vật là:","options":[{"id":"A","label":"A","text":"4 m/s"},{"id":"B","label":"B","text":"6 m/s"},{"id":"C","label":"C","text":"8 m/s"},{"id":"D","label":"D","text":"16 m/s"}],"correctAnswer":"C","explanation":"Áp dụng v = v0 + a·t = 0 + 2·4 = 8 m/s."}]}'::jsonb,
         true, 'published', 120),
        (v_les_id, 'vl10-b9-summary', 'Tổng kết Bài 9', 'SUMMARY', 5,
         '{"heading":"Hệ thống công thức cần thuộc","keyTakeaways":["Xác định đúng chiều dương và dấu của v0, a trước khi thay số.","Nếu bài toán không nhắc tới thời gian t, ưu tiên công thức v² - v0² = 2ad."],"importantFormulas":[{"label":"Phương trình vận tốc","latex":"v = v_0 + a t"},{"label":"Phương trình độ dịch chuyển","latex":"d = v_0 t + \\frac{1}{2} a t^2"}],"nextFocus":"Bài 10: Sự rơi tự do."}'::jsonb,
         true, 'published', 90)
      on conflict (lesson_id, section_key) do nothing;
    end if;
  end if;

  -- ---------------------------------------------------------------------------
  -- B. Seed Starter Curricula & Published Sample Lessons for 5 Other Core Subjects
  -- ---------------------------------------------------------------------------
  -- 1) Toán học 10
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  )
  values (
    'GDPT2018-THPT-L10-TOAN-KNTT',
    'Toán học 10 - Kết nối tri thức với cuộc sống',
    'high_school', 10, 'Toán học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Mệnh đề, tập hợp, bất phương trình bậc nhất hai ẩn, hàm số bậc hai và hệ thức lượng trong tam giác.',
    '/assets/subjects/math.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update
    set thumbnail_url = excluded.thumbnail_url,
        description = excluded.description,
        is_active = true
  returning id into v_curr_math;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_math, null, 'TOAN10-CH1', 'Chương I. Mệnh đề và Tập hợp', 'Chương I. Mệnh đề và Tập hợp', 'chuong-1-menh-de-va-tap-hop', 'chapter', 0, 1, 'Mệnh đề toán học, mệnh đề đảo, tập hợp và các phép toán trên tập hợp.', 'Mệnh đề toán học, mệnh đề đảo, tập hợp và các phép toán trên tập hợp.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values
    (v_curr_math, v_ch_id, 'TOAN10-B01', 'Bài 1. Mệnh đề', 'Bài 1. Mệnh đề', 'bai-1-menh-de', 'lesson', 1, 1, 'Nhận biết mệnh đề đúng/sai, mệnh đề phủ định, kéo theo và tương đương.', 'Nhận biết mệnh đề đúng/sai, mệnh đề phủ định, kéo theo và tương đương.', 2, 'needs_review', true),
    (v_curr_math, v_ch_id, 'TOAN10-B02', 'Bài 2. Tập hợp và các phép toán trên tập hợp', 'Bài 2. Tập hợp và các phép toán trên tập hợp', 'bai-2-tap-hop', 'lesson', 1, 2, 'Giao, hợp, hiệu của hai tập hợp và biểu diễn trên trục số.', 'Giao, hợp, hiệu của hai tập hợp và biểu diễn trên trục số.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title;

  select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_math and code = 'TOAN10-B01';
  if v_kn_id is not null then
    insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
    values (v_curr_math, v_ch_id, v_kn_id, 'bai-1-menh-de', 'Bài 1. Mệnh đề', 'Khái niệm mệnh đề, mệnh đề chứa biến, mệnh đề phủ định và kéo theo.', '["Phân biệt mệnh đề và câu không phải mệnh đề", "Lập mệnh đề phủ định và xét tính đúng sai"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
    on conflict (knowledge_node_id) do update set status = 'published'
    returning id into v_les_id;

    insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
    values
      (v_les_id, 'math10-b1-text', 'Khái niệm mệnh đề toán học', 'TEXT', 1,
       '{"heading":"Thế nào là một mệnh đề?","paragraphs":["Mỗi mệnh đề phải hoặc đúng hoặc sai. Một khẳng định không thể vừa đúng vừa sai, và những câu hỏi, câu cảm thán không phải là mệnh đề."],"bullets":["Ví dụ đúng: 2 là số nguyên tố chẵn duy nhất.","Ví dụ sai: 15 chia hết cho 4.","Câu chứa biến như x + 2 > 5 là mệnh đề chứa biến."]}'::jsonb, true, 'published', 140),
      (v_les_id, 'math10-b1-formula', 'Kí hiệu mệnh đề phủ định và kéo theo', 'FORMULA', 2,
       '{"title":"Kí hiệu logic cơ bản","latex":"P \\Rightarrow Q, \\quad \\overline{P}, \\quad P \\Leftrightarrow Q","description":"Mệnh đề P kéo theo Q chỉ sai khi P đúng mà Q sai.","variables":[{"symbol":"\\overline{P}","name":"Mệnh đề phủ định của P","unit":"Logic"},{"symbol":"P \\Rightarrow Q","name":"Mệnh đề kéo theo","unit":"Logic"}]}'::jsonb, true, 'published', 120),
      (v_les_id, 'math10-b1-sum', 'Tổng kết Bài 1 Toán 10', 'SUMMARY', 3,
       '{"heading":"Ghi nhớ nhanh","keyTakeaways":["Mệnh đề luôn có tính đúng hoặc sai xác định.","Phủ định của ∀ là ∃ và ngược lại."],"nextFocus":"Bài 2: Tập hợp và các phép toán giao, hợp, hiệu."}'::jsonb, true, 'published', 80)
    on conflict (lesson_id, section_key) do nothing;
  end if;

  -- 2) Hóa học 10
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  )
  values (
    'GDPT2018-THPT-L10-HOAHOC-KNTT',
    'Hóa học 10 - Kết nối tri thức với cuộc sống',
    'high_school', 10, 'Hóa học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Cấu tạo nguyên tử, bảng tuần hoàn các nguyên tố hóa học, liên kết hóa học và năng lượng phản ứng.',
    '/assets/subjects/chemistry.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update
    set thumbnail_url = excluded.thumbnail_url,
        description = excluded.description,
        is_active = true
  returning id into v_curr_chem;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_chem, null, 'HOA10-CH1', 'Chương I. Cấu tạo nguyên tử', 'Chương I. Cấu tạo nguyên tử', 'chuong-1-cau-tao-nguyen-tu', 'chapter', 0, 1, 'Thành phần nguyên tử, nguyên tố hóa học, đồng vị và vỏ electron.', 'Thành phần nguyên tử, nguyên tố hóa học, đồng vị và vỏ electron.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_chem, v_ch_id, 'HOA10-B01', 'Bài 1. Thành phần của nguyên tử', 'Bài 1. Thành phần của nguyên tử', 'bai-1-thanh-phan-nguyen-tu', 'lesson', 1, 1, 'Hạt proton, neutron, electron và kích thước, khối lượng nguyên tử.', 'Hạt proton, neutron, electron và kích thước, khối lượng nguyên tử.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_chem, v_ch_id, v_kn_id, 'bai-1-thanh-phan-nguyen-tu', 'Bài 1. Thành phần của nguyên tử', 'Tìm hiểu các hạt cơ bản cấu tạo nên hạt nhân và lớp vỏ nguyên tử.', '["Nêu được điện tích và khối lượng tương đối của p, n, e", "Tính được số khối A = Z + N"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'chem10-b1-text', 'Ba loại hạt cơ bản trong nguyên tử', 'TEXT', 1,
     '{"heading":"Hạt nhân và lớp vỏ electron","paragraphs":["Nguyên tử trung hòa về điện gồm hạt nhân mang điện tích dương (chứa proton mang điện +1 và neutron không mang điện) và lớp vỏ gồm các electron mang điện tích -1 chuyển động xung quanh.","Vì nguyên tử trung hòa điện nên số proton (Z) luôn bằng số electron."]}'::jsonb, true, 'published', 120),
    (v_les_id, 'chem10-b1-formula', 'Công thức số khối hạt nhân', 'FORMULA', 2,
     '{"title":"Số khối A của hạt nhân","latex":"A = Z + N","description":"Số khối A bằng tổng số hạt proton (Z) và số hạt neutron (N).","variables":[{"symbol":"A","name":"Số khối","unit":"Hạt"},{"symbol":"Z","name":"Số hiệu nguyên tử (số proton)","unit":"Hạt"},{"symbol":"N","name":"Số neutron","unit":"Hạt"}]}'::jsonb, true, 'published', 120)
  on conflict (lesson_id, section_key) do nothing;

  -- 3) Sinh học 10
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  )
  values (
    'GDPT2018-THPT-L10-SINHHOC-KNTT',
    'Sinh học 10 - Kết nối tri thức với cuộc sống',
    'high_school', 10, 'Sinh học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Sinh học tế bào, các nguyên tố hóa học, phân tử sinh học và chuyển hóa năng lượng trong tế bào.',
    '/assets/subjects/biology.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update
    set thumbnail_url = excluded.thumbnail_url,
        description = excluded.description,
        is_active = true
  returning id into v_curr_bio;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_bio, null, 'SINH10-CH1', 'Chương I. Thành phần hóa học của tế bào', 'Chương I. Thành phần hóa học của tế bào', 'chuong-1-thanh-phan-hoa-hoc-te-bao', 'chapter', 0, 1, 'Khái quát về tế bào, nước và các phân tử sinh học.', 'Khái quát về tế bào, nước và các phân tử sinh học.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_bio, v_ch_id, 'SINH10-B01', 'Bài 1. Khái quát về tế bào', 'Bài 1. Khái quát về tế bào', 'bai-1-khai-quat-ve-te-bao', 'lesson', 1, 1, 'Học thuyết tế bào và vai trò của tế bào là đơn vị cơ bản của sự sống.', 'Học thuyết tế bào và vai trò của tế bào là đơn vị cơ bản của sự sống.', 1, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_bio, v_ch_id, v_kn_id, 'bai-1-khai-quat-ve-te-bao', 'Bài 1. Khái quát về tế bào', 'Khám phá học thuyết tế bào và các đặc điểm chung của mọi tế bào sống.', '["Trình bày nội dung học thuyết tế bào", "Giải thích vì sao tế bào là đơn vị cấu trúc và chức năng của cơ thể sống"]'::jsonb, 18, 1, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'bio10-b1-text', 'Nội dung cốt lõi của Học thuyết tế bào', 'TEXT', 1,
     '{"heading":"Tế bào — đơn vị cơ bản của sự sống","paragraphs":["Mọi sinh vật đều được cấu tạo từ một hoặc nhiều tế bào. Tế bào mới chỉ được sinh ra từ tế bào trước đó thông qua phân chia.","Tất cả các tế bào đều có màng sinh chất, tế bào chất và vùng nhân hoặc nhân chứa vật chất di truyền ADN."]}'::jsonb, true, 'published', 120),
    (v_les_id, 'bio10-b1-sum', 'Tổng kết Bài 1 Sinh học 10', 'SUMMARY', 2,
     '{"heading":"Ghi nhớ","keyTakeaways":["Tế bào là đơn vị nhỏ nhất có đầy đủ đặc trưng của sự sống.","Các hoạt động trao đổi chất và di truyền đều diễn ra ở cấp độ tế bào."]}'::jsonb, true, 'published', 80)
  on conflict (lesson_id, section_key) do nothing;

  -- 4) Tin học 10
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  )
  values (
    'GDPT2018-THPT-L10-TINHOC-KNTT',
    'Tin học 10 - Kết nối tri thức với cuộc sống',
    'high_school', 10, 'Tin học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Thông tin và dữ liệu, biểu diễn nhị phân, mạng máy tính, đạo đức số và lập trình Python cơ bản.',
    '/assets/subjects/informatics.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update
    set thumbnail_url = excluded.thumbnail_url,
        description = excluded.description,
        is_active = true
  returning id into v_curr_inf;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_inf, null, 'TIN10-CH1', 'Chủ đề 1. Máy tính và xã hội tri thức', 'Chủ đề 1. Máy tính và xã hội tri thức', 'chu-de-1-may-tinh-va-xa-hoi-tri-thuc', 'chapter', 0, 1, 'Thông tin, dữ liệu, hệ nhị phân và thiết bị số thông minh.', 'Thông tin, dữ liệu, hệ nhị phân và thiết bị số thông minh.', 1, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_inf, v_ch_id, 'TIN10-B01', 'Bài 1. Thông tin và xử lí thông tin', 'Bài 1. Thông tin và xử lí thông tin', 'bai-1-thong-tin-va-xu-li-thong-tin', 'lesson', 1, 1, 'Phân biệt thông tin và dữ liệu, các đơn vị đo dung lượng thông tin.', 'Phân biệt thông tin và dữ liệu, các đơn vị đo dung lượng thông tin.', 1, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_inf, v_ch_id, v_kn_id, 'bai-1-thong-tin-va-xu-li-thong-tin', 'Bài 1. Thông tin và xử lí thông tin', 'Phân biệt dữ liệu với thông tin và cách máy tính biểu diễn dữ liệu bằng bit/byte.', '["Phân biệt dữ liệu và thông tin trong tình huống thực tế", "Quy đổi giữa các đơn vị Bit, Byte, KB, MB, GB"]'::jsonb, 18, 1, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'inf10-b1-text', 'Dữ liệu, thông tin và đơn vị đo dữ liệu', 'TEXT', 1,
     '{"heading":"Từ dữ liệu thô tới thông tin hữu ích","paragraphs":["Dữ liệu là các con số, văn bản, hình ảnh, âm thanh được thu thập và lưu trữ trong máy tính. Thông tin là ý nghĩa rút ra từ dữ liệu sau khi được xử lí trong một ngữ cảnh cụ thể.","Trong máy tính, mọi dữ liệu đều được mã hóa thành dãy bit (0 và 1), với 1 Byte = 8 bit."]}'::jsonb, true, 'published', 120),
    (v_les_id, 'inf10-b1-sum', 'Tổng kết Bài 1 Tin học 10', 'SUMMARY', 2,
     '{"heading":"Ghi nhớ","keyTakeaways":["1 Byte = 8 bit; 1 KB = 1024 Byte.","Máy tính xử lí dữ liệu bằng phần cứng và thuật toán để tạo ra thông tin."]}'::jsonb, true, 'published', 80)
  on conflict (lesson_id, section_key) do nothing;

  -- 5) Tiếng Anh 10
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  )
  values (
    'GDPT2018-THPT-L10-TIENGANH-GLOBAL',
    'Tiếng Anh 10 - Global Success',
    'high_school', 10, 'Tiếng Anh', '2018 General Education Curriculum', 'Global Success (Kết nối tri thức)', '2024-2025',
    'Ngữ pháp trọng tâm, từ vựng theo chủ điểm Family Life, Environment, Music và kỹ năng đọc hiểu học thuật.',
    '/assets/subjects/english.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update
    set thumbnail_url = excluded.thumbnail_url,
        description = excluded.description,
        is_active = true
  returning id into v_curr_eng;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_eng, null, 'ENG10-U1', 'Unit 1. Family Life', 'Unit 1. Family Life', 'unit-1-family-life', 'chapter', 0, 1, 'Household chores vocabulary and Present Simple vs. Present Continuous.', 'Household chores vocabulary and Present Simple vs. Present Continuous.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_eng, v_ch_id, 'ENG10-U1-L1', 'Lesson 1. Present Simple vs. Present Continuous', 'Lesson 1. Present Simple vs. Present Continuous', 'present-simple-vs-present-continuous', 'lesson', 1, 1, 'Distinguish daily habits/facts from ongoing temporary actions.', 'Distinguish daily habits/facts from ongoing temporary actions.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_eng, v_ch_id, v_kn_id, 'present-simple-vs-present-continuous', 'Lesson 1. Present Simple vs. Present Continuous', 'Cách dùng và dấu hiệu nhận biết thì Hiện tại đơn và Hiện tại tiếp diễn trong ngữ cảnh đời sống gia đình.', '["Phân biệt động từ chỉ thói quen với hành động đang diễn ra tại thời điểm nói", "Áp dụng đúng cấu trúc câu khẳng định, phủ định, nghi vấn"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'eng10-u1-text', 'Khi nào dùng Present Simple vs. Present Continuous?', 'TEXT', 1,
     '{"heading":"So sánh hai thì hiện tại cốt lõi","paragraphs":["Present Simple (Hiện tại đơn) diễn tả thói quen lặp lại hằng ngày, lịch trình cố định hoặc sự thật hiển nhiên (dấu hiệu: always, usually, every day).","Present Continuous (Hiện tại tiếp diễn) diễn tả hành động đang diễn ra ngay lúc nói hoặc sự việc tạm thời quanh thời điểm hiện tại (dấu hiệu: now, at the moment, Look!)."]}'::jsonb, true, 'published', 130),
    (v_les_id, 'eng10-u1-sum', 'Tổng kết Unit 1 Grammar', 'SUMMARY', 2,
     '{"heading":"Key Takeaways","keyTakeaways":["Thói quen hằng ngày -> S + V(s/es).","Đang diễn ra lúc nói -> S + am/is/are + V-ing.","Stative verbs (know, love, want) thường không chia tiếp diễn."]}'::jsonb, true, 'published', 80)
  on conflict (lesson_id, section_key) do nothing;
end $$;
