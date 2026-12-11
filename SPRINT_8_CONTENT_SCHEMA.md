# STUDYHUB 2.0 — SPRINT 8 CONTENT SCHEMA SPECIFICATION

Tài liệu chuẩn hóa `content_json` cho **8 loại Lesson Section** và **6 Interactive Learning Widgets** được kiểm duyệt bởi `/server/learning/contentValidator.ts` và hiển thị qua `/src/components/learning/LessonRenderer.tsx`.

---

## 1. Quy tắc bảo mật chung cho mọi trường văn bản & media
- Từ chối ngay (`400 UNSAFE_CONTENT_REJECTED`) mọi chuỗi chứa `<script>`, `<iframe>`, `<object>`, `<embed>`, thuộc tính `on*=`, `javascript:`, `vbscript:`, `data:text/html`, `\href{javascript:}`, `\url{javascript:}`.
- Mọi URL hình ảnh chỉ chấp nhận đường dẫn nội bộ tương đối (`/assets/...`, không có `..`) hoặc `https://`.
- Mọi URL video chỉ chấp nhận `https://` từ `youtube.com`, `youtu.be`, `vimeo.com`, hoặc tệp `.mp4/.webm/.ogg` qua `https://`.

---

## 2. Schema 8 loại Section (`lesson_sections.section_type`)

1. **`TEXT`**:
   ```json
   {
     "heading": "string (optional)",
     "paragraphs": ["string (required >= 1 unless bullets present)"],
     "bullets": ["string (optional)"],
     "note": "string (optional)"
   }
   ```
2. **`FORMULA`**:
   ```json
   {
     "title": "string (optional)",
     "latex": "v = v_0 + a \\cdot t",
     "description": "string (optional)",
     "siUnit": "m/s",
     "variables": [
       { "symbol": "v", "name": "Vận tốc", "unit": "m/s", "description": "optional" }
     ],
     "usageExample": {
       "problem": "string",
       "solutionSteps": ["string"],
       "result": "string"
     }
   }
   ```
3. **`IMAGE`**:
   ```json
   { "url": "/assets/diagram.png", "alt": "string", "caption": "string (optional)", "aspectRatio": "16:9 | 4:3 | 1:1" }
   ```
4. **`VIDEO`**:
   ```json
   { "url": "https://www.youtube.com/watch?v=...", "title": "string", "durationLabel": "04:30", "caption": "string (optional)" }
   ```
5. **`EXAMPLE`**:
   ```json
   {
     "problemTitle": "string (optional)",
     "problemStatement": "string",
     "givenData": ["string"],
     "steps": [
       { "stepNumber": 1, "title": "string", "expression": "optional latex", "explanation": "string", "why": "optional" }
     ],
     "finalAnswer": "string",
     "commonMistake": "string (optional)"
   }
   ```
6. **`CALLOUT`**:
   ```json
   { "variant": "remember | note | warning | key_point", "title": "string", "body": "string", "bullets": ["string"] }
   ```
7. **`INTERACTIVE`** (6 `widgetType` bên dưới)
8. **`SUMMARY`**:
   ```json
   {
     "heading": "string (optional)",
     "keyTakeaways": ["string (>= 1)"],
     "importantFormulas": [{ "label": "string", "latex": "string" }],
     "nextFocus": "string (optional)"
   }
   ```

---

## 3. Schema 6 Interactive Widgets (`section_type = "INTERACTIVE"`)

1. **`formula_explorer`**: Dùng chung payload `formulaExplorer` giống `FORMULA`, hỗ trợ chọn đại lượng và xem ví dụ áp dụng nhanh.
2. **`concept_cards`**: `{ "widgetType": "concept_cards", "conceptCards": [{ "id", "term", "definition", "example", "takeaway" }] }`
3. **`step_example`**: `{ "widgetType": "step_example", "stepExample": <EXAMPLE payload> }`
4. **`quick_check`**: `{ "widgetType": "quick_check", "quickCheck": [{ "id", "questionType": "multiple_choice | true_false | short_answer", "prompt", "options": [{ "id", "label", "text" }], "correctAnswer", "explanation" }] }`
5. **`interactive_diagram`**: `{ "widgetType": "interactive_diagram", "diagram": { "title", "imageUrl?", "caption?", "hotspots": [{ "id", "label", "xPercent": 0..100, "yPercent": 0..100, "description" }] } }`
6. **`flashcards`**: `{ "widgetType": "flashcards", "flashcards": [{ "id", "front", "back", "hint?" }] }`
