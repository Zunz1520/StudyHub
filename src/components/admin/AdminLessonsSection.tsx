import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Code2,
  Eye,
  FilePlus2,
  History,
  LayoutList,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import type {
  AdminLessonSummary,
  LessonPublicationStatus,
  LessonSectionItem,
  LessonSectionType,
} from "../../types/learning";
import LessonRenderer from "../learning/LessonRenderer";

interface AdminLessonsSectionProps {
  canCreate: boolean;
  canEdit: boolean;
  canSubmitReview: boolean;
  canApprove: boolean;
  canPublish: boolean;
  canRevoke: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}

interface DraftSectionForm {
  sectionKey: string;
  title: string;
  sectionType: LessonSectionType;
  estimatedSeconds: number;
  contentJsonText: string;
  editorMode: "form" | "json";
}

const ALL_SECTION_TYPES: LessonSectionType[] = [
  "HEADING",
  "TEXT",
  "FORMULA",
  "TABLE",
  "EXAMPLE",
  "CALLOUT",
  "QUESTION",
  "INTERACTIVE",
  "IMAGE",
  "VIDEO",
  "SUMMARY",
];

const SECTION_TYPE_TEMPLATES: Record<LessonSectionType, Record<string, unknown>> = {
  HEADING: {
    level: 2,
    text: "Khái niệm và kiến thức trọng tâm",
    subtitle: "Tóm tắt mục tiêu và ý nghĩa cốt lõi của phần học này.",
  },
  TEXT: {
    heading: "Nội dung lý thuyết trọng tâm",
    paragraphs: [
      "Trình bày khái niệm cốt lõi rõ ràng, chính xác theo chương trình GDPT 2018.",
    ],
    bullets: ["Ý chính 1", "Ý chính 2"],
    note: "Ghi chú thêm điều kiện áp dụng nếu có.",
  },
  FORMULA: {
    title: "Biểu thức / Quy tắc trọng tâm",
    latex: "y = a \\cdot x + b",
    description: "Mô tả ý nghĩa các thành phần trong biểu thức hoặc quy tắc.",
    siUnit: "",
    variables: [
      { symbol: "y", name: "Đại lượng phụ thuộc", unit: "" },
      { symbol: "x", name: "Biến / Đại lượng đầu vào", unit: "" },
    ],
  },
  IMAGE: {
    url: "/assets/lesson-diagram-placeholder.png",
    alt: "Hình minh họa bài học",
    caption: "Chú thích ngắn gọn cho hình ảnh minh họa.",
    aspectRatio: "16:9",
  },
  VIDEO: {
    url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    title: "Video minh họa kiến thức",
    durationLabel: "04:30",
    caption: "Quan sát nội dung minh họa và ghi chú lại các ý chính.",
  },
  TABLE: {
    title: "Bảng tổng hợp đối chiếu",
    caption: "So sánh các trường hợp hoặc khái niệm trọng tâm trong bài",
    headers: ["Tiêu chí", "Trường hợp A", "Trường hợp B"],
    rows: [
      ["Đặc điểm", "Mô tả A", "Mô tả B"],
      ["Ví dụ minh họa", "Ví dụ A", "Ví dụ B"],
    ],
  },
  EXAMPLE: {
    problemTitle: "Ví dụ minh họa từng bước",
    problemStatement:
      "Nêu rõ giả thiết và yêu cầu cần giải quyết của bài toán hoặc tình huống mẫu.",
    givenData: ["Dữ kiện 1", "Dữ kiện 2"],
    steps: [
      {
        stepNumber: 1,
        title: "Phân tích dữ kiện và chọn hướng giải",
        expression: "Bước 1",
        explanation: "Xác định định nghĩa, quy tắc hoặc công thức phù hợp với đề bài.",
        why: "Liên hệ trực tiếp giả thiết đã cho với đại lượng cần tìm.",
      },
      {
        stepNumber: 2,
        title: "Thực hiện giải và kết luận",
        expression: "Kết quả",
        explanation: "Trình bày các bước tính toán hoặc lập luận rõ ràng, đầy đủ.",
      },
    ],
    finalAnswer: "Kết luận cuối cùng",
    commonMistake: "Kiểm tra điều kiện áp dụng và đơn vị trước khi kết luận.",
  },
  CALLOUT: {
    variant: "remember",
    title: "Ghi nhớ trọng tâm",
    body: "Tóm tắt nguyên tắc, điều kiện áp dụng hoặc lưu ý quan trọng của bài học.",
    bullets: [
      "Kiểm tra điều kiện áp dụng của định nghĩa hoặc công thức",
      "Đối chiếu đơn vị và ngữ cảnh trước khi trả lời",
    ],
  },
  QUESTION: {
    prompt: "Câu hỏi tự kiểm tra nhanh kiến thức vừa học:",
    questionType: "multiple_choice",
    options: [
      { id: "A", label: "A", text: "Phương án A (Đúng)" },
      { id: "B", label: "B", text: "Phương án B" },
      { id: "C", label: "C", text: "Phương án C" },
      { id: "D", label: "D", text: "Phương án D" },
    ],
    correctAnswer: "A",
    explanation: "Giải thích ngắn gọn lý do phương án A đúng theo nội dung bài học.",
  },
  INTERACTIVE: {
    widgetType: "quick_check",
    instructions: "Chọn đáp án đúng để tự kiểm tra kiến thức vừa học.",
    quickCheck: [
      {
        id: "qc-1",
        questionType: "multiple_choice",
        prompt: "Phát biểu nào sau đây đúng với nội dung trọng tâm vừa học?",
        options: [
          { id: "A", label: "A", text: "Nhận định chính xác 1" },
          { id: "B", label: "B", text: "Nhận định chưa đầy đủ" },
          { id: "C", label: "C", text: "Nhận định sai lệch" },
        ],
        correctAnswer: "A",
        explanation: "Đối chiếu lại định nghĩa và ví dụ trong bài để thấy phương án A chính xác.",
      },
    ],
  },
  SUMMARY: {
    heading: "Tổng kết kiến thức bài học",
    keyTakeaways: [
      "Nắm vững khái niệm cốt lõi, bản chất và điều kiện áp dụng.",
      "Biết cách phân tích dữ kiện và vận dụng giải bài tập tiêu biểu.",
    ],
    importantFormulas: [{ label: "Nội dung cốt lõi", latex: "f(x) = y" }],
    nextFocus: "Chuyển sang bài luyện tập tổng hợp và kiểm tra mức độ nắm vững.",
  },
};

const STATUS_LABELS: Record<LessonPublicationStatus, string> = {
  draft: "Bản nháp",
  in_review: "Chờ kiểm duyệt",
  approved: "Đã duyệt (chờ xuất bản)",
  published: "Đã xuất bản",
  archived: "Đã thu hồi / Lưu trữ",
};

function safeParseRecord(jsonText: string): { ok: true; data: Record<string, any> } | { ok: false } {
  try {
    const parsed = JSON.parse(jsonText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, data: parsed as Record<string, any> };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export default function AdminLessonsSection({
  canCreate,
  canEdit,
  canSubmitReview,
  canApprove,
  canPublish,
  canRevoke,
  refreshTick,
  onToast,
}: AdminLessonsSectionProps) {
  const [lessons, setLessons] = useState<AdminLessonSummary[]>([]);
  const [curricula, setCurricula] = useState<
    Array<{ id: string; code: string; title: string; subject: string; grade: number }>
  >([]);
  const [availableNodes, setAvailableNodes] = useState<
    Array<{
      id: string;
      curriculumId: string;
      code: string;
      title: string;
      hasLessonRecord: boolean;
    }>
  >([]);

  const [filterCurriculumId, setFilterCurriculumId] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [search, setSearch] = useState<string>("");

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<boolean>(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [summary, setSummary] = useState<string>("");
  const [objectivesText, setObjectivesText] = useState<string>("");
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(20);
  const [difficultyLevel, setDifficultyLevel] = useState<number>(2);
  const [sections, setSections] = useState<DraftSectionForm[]>([]);
  const [lessonMeta, setLessonMeta] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [reviewComment, setReviewComment] = useState<string>("");

  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const data = await adminApi.listAdminLessons({
        curriculumId: filterCurriculumId || undefined,
        status: filterStatus,
        search: search.trim() || undefined,
      });
      setLessons(data.lessons ?? []);
      setCurricula(data.availableCurricula ?? []);
      setAvailableNodes(data.availableLessonNodes ?? []);
    } catch (err: any) {
      setError(err?.message || "Không thể tải danh sách bài học.");
    } finally {
      setLoadingList(false);
    }
  }, [filterCurriculumId, filterStatus, search]);

  useEffect(() => {
    loadList();
  }, [loadList, refreshTick]);

  const loadLessonDetail = async (lessonId: string) => {
    setIsCreatingNew(false);
    setSelectedLessonId(lessonId);
    setLoadingDetail(true);
    setError(null);
    try {
      const data = await adminApi.getAdminLessonDetail(lessonId);
      setLessonMeta(data.lesson);
      setSelectedNodeId(data.lesson.knowledgeNodeId);
      setTitle(data.lesson.title);
      setSummary(data.lesson.summary ?? "");
      setObjectivesText((data.lesson.learningObjectives ?? []).join("\n"));
      setEstimatedMinutes(data.lesson.estimatedMinutes ?? 20);
      setDifficultyLevel(data.lesson.difficultyLevel ?? 2);
      setSections(
        (data.sections ?? []).map((sec: LessonSectionItem) => ({
          sectionKey: sec.sectionKey,
          title: sec.title,
          sectionType: sec.sectionType,
          estimatedSeconds: sec.estimatedSeconds,
          contentJsonText: JSON.stringify(sec.contentJson ?? {}, null, 2),
          editorMode: "form",
        }))
      );
      setVersions(data.versions ?? []);
      setReviews(data.reviews ?? []);
    } catch (err: any) {
      setError(err?.message || "Không thể tải chi tiết bài học.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const startCreateLesson = () => {
    const firstAvailable = availableNodes.find((n) => !n.hasLessonRecord);
    setIsCreatingNew(true);
    setSelectedLessonId(null);
    setLessonMeta(null);
    setSelectedNodeId(firstAvailable?.id ?? "");
    setTitle(firstAvailable?.title ?? "");
    setSummary("");
    setObjectivesText("");
    setEstimatedMinutes(20);
    setDifficultyLevel(2);
    setSections([
      {
        sectionKey: "sec-1",
        title: "Khái niệm trọng tâm",
        sectionType: "TEXT",
        estimatedSeconds: 180,
        contentJsonText: JSON.stringify(SECTION_TYPE_TEMPLATES.TEXT, null, 2),
        editorMode: "form",
      },
    ]);
    setVersions([]);
    setReviews([]);
    setPreviewMode(false);
  };

  const unauthoredNodes = useMemo(
    () => availableNodes.filter((n) => !n.hasLessonRecord),
    [availableNodes]
  );

  const parsedPreviewSections: LessonSectionItem[] = useMemo(() => {
    return sections.map((sec, idx) => {
      const parsed = safeParseRecord(sec.contentJsonText);
      return {
        id: `preview-${idx}`,
        lessonId: selectedLessonId ?? "preview",
        sectionKey: sec.sectionKey,
        title: sec.title,
        sectionType: sec.sectionType,
        sortOrder: idx + 1,
        contentJson: parsed.ok ? parsed.data : {},
        metadata: {},
        isPublished: false,
        status: "draft",
        estimatedSeconds: sec.estimatedSeconds,
      };
    });
  }, [sections, selectedLessonId]);

  const handleAddSection = (sectionType: LessonSectionType) => {
    const nextIdx = sections.length + 1;
    setSections((prev) => [
      ...prev,
      {
        sectionKey: `sec-${Date.now().toString(36)}-${nextIdx}`,
        title: `Mục ${nextIdx} (${sectionType})`,
        sectionType,
        estimatedSeconds: 150,
        contentJsonText: JSON.stringify(SECTION_TYPE_TEMPLATES[sectionType], null, 2),
        editorMode: "form",
      },
    ]);
  };

  const moveSection = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const updateSectionContentJson = (
    idx: number,
    updater: (current: Record<string, any>) => Record<string, any>
  ) => {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== idx) return sec;
        const parsed = safeParseRecord(sec.contentJsonText);
        const base = parsed.ok
          ? parsed.data
          : { ...SECTION_TYPE_TEMPLATES[sec.sectionType] };
        const nextObj = updater(base);
        return {
          ...sec,
          contentJsonText: JSON.stringify(nextObj, null, 2),
        };
      })
    );
  };

  const handleSave = async () => {
    setError(null);
    let parsedSections: Array<Record<string, unknown>> = [];
    try {
      parsedSections = sections.map((sec, idx) => ({
        sectionKey: sec.sectionKey.trim() || `sec-${idx + 1}`,
        title: sec.title.trim(),
        sectionType: sec.sectionType,
        sortOrder: idx + 1,
        estimatedSeconds: Number(sec.estimatedSeconds) || 120,
        contentJson: JSON.parse(sec.contentJsonText),
      }));
    } catch {
      setError("Một trong các section có JSON nội dung không hợp lệ. Vui lòng kiểm tra lại cú pháp JSON.");
      return;
    }

    const learningObjectives = objectivesText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (isCreatingNew) {
        if (!selectedNodeId) {
          throw new Error("Vui lòng chọn chủ đề kiến thức trong cây chương trình.");
        }
        const created = await adminApi.createAdminLesson({
          knowledgeNodeId: selectedNodeId,
          title: title.trim(),
          summary: summary.trim() || null,
          learningObjectives,
          estimatedMinutes: Number(estimatedMinutes),
          difficultyLevel: Number(difficultyLevel),
          sections: parsedSections,
        });
        onToast("Đã tạo bản nháp bài học mới.");
        await loadList();
        await loadLessonDetail(created.lesson.id);
      } else if (selectedLessonId) {
        const updated = await adminApi.updateAdminLesson(selectedLessonId, {
          title: title.trim(),
          summary: summary.trim() || null,
          learningObjectives,
          estimatedMinutes: Number(estimatedMinutes),
          difficultyLevel: Number(difficultyLevel),
          sections: parsedSections,
        });
        setLessonMeta(updated.lesson);
        setVersions(updated.versions ?? []);
        setReviews(updated.reviews ?? []);
        onToast(`Đã lưu bản nháp v${updated.lesson.currentVersion}.`);
        await loadList();
      }
    } catch (err: any) {
      setError(err?.message || "Lưu bài học thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const handleWorkflowAction = async (
    action: "submit_review" | "approve" | "request_changes" | "publish" | "revoke"
  ) => {
    if (!selectedLessonId) return;
    setSaving(true);
    setError(null);
    try {
      let updated: any;
      if (action === "submit_review") {
        updated = await adminApi.submitAdminLessonReview(selectedLessonId, reviewComment || undefined);
        onToast("Đã gửi bài học lên hàng đợi kiểm duyệt.");
      } else if (action === "approve") {
        updated = await adminApi.approveAdminLesson(selectedLessonId, "approve", reviewComment || undefined);
        onToast("Đã phê duyệt nội dung bài học.");
      } else if (action === "request_changes") {
        updated = await adminApi.approveAdminLesson(
          selectedLessonId,
          "request_changes",
          reviewComment || "Cần chỉnh sửa lại nội dung"
        );
        onToast("Đã trả bài học về trạng thái nháp để chỉnh sửa.");
      } else if (action === "publish") {
        updated = await adminApi.publishAdminLesson(selectedLessonId, reviewComment || undefined);
        onToast("Đã xuất bản bài học cho học sinh.");
      } else {
        updated = await adminApi.revokeAdminLesson(selectedLessonId, reviewComment || undefined);
        onToast("Đã thu hồi bài học khỏi danh sách xuất bản.");
      }
      setLessonMeta(updated.lesson);
      setVersions(updated.versions ?? []);
      setReviews(updated.reviews ?? []);
      setReviewComment("");
      await loadList();
    } catch (err: any) {
      setError(err?.message || "Thao tác quy trình thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const renderStructuredBlockEditor = (sec: DraftSectionForm, idx: number) => {
    const parsed = safeParseRecord(sec.contentJsonText);
    if (!parsed.ok || sec.editorMode === "json") {
      return (
        <div className="space-y-1.5">
          {!parsed.ok && (
            <div className="text-[11px] text-[#9E382E] dark:text-[#F09A91]">
              JSON hiện tại chưa hợp lệ — hãy sửa cú pháp JSON bên dưới trước khi chuyển về trình chỉnh sửa form.
            </div>
          )}
          <textarea
            rows={7}
            value={sec.contentJsonText}
            onChange={(e) =>
              setSections((prev) =>
                prev.map((s, i) =>
                  i === idx ? { ...s, contentJsonText: e.target.value } : s
                )
              )
            }
            className="w-full p-2.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] font-mono text-[11px] text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          />
        </div>
      );
    }

    const data = parsed.data;
    const inputCls =
      "w-full px-2.5 py-1.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]";
    const labelCls = "block text-[11px] font-medium text-[#858579] dark:text-[#9BA59B] mb-1";

    if (sec.sectionType === "HEADING") {
      return (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <div>
            <label className={labelCls}>Cấp đề mục</label>
            <select
              value={Number(data.level ?? 2)}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, level: Number(e.target.value) }))
              }
              className={inputCls}
            >
              <option value={1}>H1 — Phần lớn</option>
              <option value={2}>H2 — Mục chính</option>
              <option value={3}>H3 — Tiểu mục</option>
              <option value={4}>H4 — Ý phụ</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className={labelCls}>Nội dung tiêu đề</label>
            <input
              type="text"
              value={String(data.text ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, text: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div className="md:col-span-4">
            <label className={labelCls}>Mô tả dẫn nhập (tuỳ chọn)</label>
            <input
              type="text"
              value={String(data.subtitle ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, subtitle: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    if (sec.sectionType === "TEXT") {
      const paragraphsText = Array.isArray(data.paragraphs) ? data.paragraphs.join("\n\n") : "";
      const bulletsText = Array.isArray(data.bullets) ? data.bullets.join("\n") : "";
      return (
        <div className="space-y-2.5">
          <div>
            <label className={labelCls}>Tiêu đề mục</label>
            <input
              type="text"
              value={String(data.heading ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, heading: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Đoạn văn chính (cách nhau bởi 1 dòng trống)</label>
            <textarea
              rows={4}
              value={paragraphsText}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  paragraphs: e.target.value
                    .split(/\n{2,}/)
                    .map((p) => p.trim())
                    .filter(Boolean),
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Các ý gạch đầu dòng (mỗi dòng 1 ý)</label>
            <textarea
              rows={3}
              value={bulletsText}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  bullets: e.target.value
                    .split("\n")
                    .map((b) => b.trim())
                    .filter(Boolean),
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Ghi chú bổ sung (tuỳ chọn)</label>
            <input
              type="text"
              value={String(data.note ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, note: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    if (sec.sectionType === "FORMULA") {
      const variables = Array.isArray(data.variables) ? data.variables : [];
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="md:col-span-2">
              <label className={labelCls}>Tên công thức / quy tắc</label>
              <input
                type="text"
                value={String(data.title ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, title: e.target.value }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Đơn vị chuẩn (nếu có)</label>
              <input
                type="text"
                value={String(data.siUnit ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, siUnit: e.target.value }))
                }
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Biểu thức LaTeX</label>
            <input
              type="text"
              value={String(data.latex ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, latex: e.target.value }))
              }
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Giải thích ý nghĩa</label>
            <textarea
              rows={2}
              value={String(data.description ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, description: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className={labelCls}>Ký hiệu & Đại lượng ({variables.length})</span>
              <button
                type="button"
                onClick={() =>
                  updateSectionContentJson(idx, (cur) => ({
                    ...cur,
                    variables: [...(Array.isArray(cur.variables) ? cur.variables : []), { symbol: "", name: "", unit: "" }],
                  }))
                }
                className="text-[11px] font-medium text-[#087D60] hover:underline whitespace-nowrap cursor-pointer"
              >
                + Thêm đại lượng
              </button>
            </div>
            {variables.map((v: any, vIdx: number) => (
              <div key={vIdx} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  type="text"
                  placeholder="Ký hiệu"
                  value={String(v?.symbol ?? "")}
                  onChange={(e) =>
                    updateSectionContentJson(idx, (cur) => {
                      const next = [...(cur.variables ?? [])];
                      next[vIdx] = { ...next[vIdx], symbol: e.target.value };
                      return { ...cur, variables: next };
                    })
                  }
                  className={`${inputCls} col-span-3 font-mono`}
                />
                <input
                  type="text"
                  placeholder="Tên đại lượng"
                  value={String(v?.name ?? "")}
                  onChange={(e) =>
                    updateSectionContentJson(idx, (cur) => {
                      const next = [...(cur.variables ?? [])];
                      next[vIdx] = { ...next[vIdx], name: e.target.value };
                      return { ...cur, variables: next };
                    })
                  }
                  className={`${inputCls} col-span-6`}
                />
                <input
                  type="text"
                  placeholder="Đơn vị"
                  value={String(v?.unit ?? "")}
                  onChange={(e) =>
                    updateSectionContentJson(idx, (cur) => {
                      const next = [...(cur.variables ?? [])];
                      next[vIdx] = { ...next[vIdx], unit: e.target.value };
                      return { ...cur, variables: next };
                    })
                  }
                  className={`${inputCls} col-span-2 font-mono`}
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSectionContentJson(idx, (cur) => ({
                      ...cur,
                      variables: (cur.variables ?? []).filter((_: unknown, vi: number) => vi !== vIdx),
                    }))
                  }
                  className="col-span-1 text-[#9E382E] hover:bg-[#F9E8E6] p-1 rounded cursor-pointer flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec.sectionType === "TABLE") {
      const headers: string[] = Array.isArray(data.headers) ? data.headers.map(String) : ["Cột 1", "Cột 2"];
      const rows: string[][] = Array.isArray(data.rows)
        ? data.rows.map((r: any) => (Array.isArray(r) ? r.map(String) : []))
        : [];
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className={labelCls}>Tiêu đề bảng</label>
              <input
                type="text"
                value={String(data.title ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, title: e.target.value }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Chú thích bảng</label>
              <input
                type="text"
                value={String(data.caption ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, caption: e.target.value }))
                }
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Tiêu đề các cột (phân tách bởi dấu |)</label>
            <input
              type="text"
              value={headers.join(" | ")}
              onChange={(e) => {
                const nextHeaders = e.target.value.split("|").map((h) => h.trim()).filter(Boolean);
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  headers: nextHeaders.length > 0 ? nextHeaders : ["Cột 1"],
                }));
              }}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className={labelCls}>Các hàng dữ liệu ({rows.length}) — mỗi ô cách nhau bởi dấu |</span>
              <button
                type="button"
                onClick={() =>
                  updateSectionContentJson(idx, (cur) => ({
                    ...cur,
                    rows: [...(Array.isArray(cur.rows) ? cur.rows : []), headers.map(() => "")],
                  }))
                }
                className="text-[11px] font-medium text-[#087D60] hover:underline whitespace-nowrap cursor-pointer"
              >
                + Thêm hàng
              </button>
            </div>
            {rows.map((row, rIdx) => (
              <div key={rIdx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={row.join(" | ")}
                  onChange={(e) => {
                    const cells = e.target.value.split("|").map((c) => c.trim());
                    updateSectionContentJson(idx, (cur) => {
                      const nextRows = [...(cur.rows ?? [])];
                      nextRows[rIdx] = cells;
                      return { ...cur, rows: nextRows };
                    });
                  }}
                  className={`${inputCls} flex-1`}
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSectionContentJson(idx, (cur) => ({
                      ...cur,
                      rows: (cur.rows ?? []).filter((_: unknown, ri: number) => ri !== rIdx),
                    }))
                  }
                  className="text-[#9E382E] hover:bg-[#F9E8E6] p-1.5 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec.sectionType === "QUESTION") {
      const options: Array<{ id: string; label: string; text: string }> = Array.isArray(data.options)
        ? data.options
        : [];
      return (
        <div className="space-y-2.5">
          <div>
            <label className={labelCls}>Đề bài câu hỏi</label>
            <textarea
              rows={2}
              value={String(data.prompt ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, prompt: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className={labelCls}>Loại câu hỏi</label>
              <select
                value={String(data.questionType ?? "multiple_choice")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, questionType: e.target.value }))
                }
                className={inputCls}
              >
                <option value="multiple_choice">Trắc nghiệm nhiều lựa chọn</option>
                <option value="true_false">Đúng / Sai</option>
                <option value="short_answer">Trả lời ngắn</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Đáp án đúng (ID phương án hoặc đáp án ngắn)</label>
              <input
                type="text"
                value={String(data.correctAnswer ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, correctAnswer: e.target.value }))
                }
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
          {String(data.questionType ?? "multiple_choice") !== "short_answer" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={labelCls}>Các phương án ({options.length})</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextChar = String.fromCharCode(65 + options.length);
                    updateSectionContentJson(idx, (cur) => ({
                      ...cur,
                      options: [
                        ...(Array.isArray(cur.options) ? cur.options : []),
                        { id: nextChar, label: nextChar, text: "" },
                      ],
                    }));
                  }}
                  className="text-[11px] font-medium text-[#087D60] hover:underline whitespace-nowrap cursor-pointer"
                >
                  + Thêm phương án
                </button>
              </div>
              {options.map((opt, oIdx) => (
                <div key={oIdx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={String(opt.id ?? opt.label ?? "")}
                    onChange={(e) =>
                      updateSectionContentJson(idx, (cur) => {
                        const next = [...(cur.options ?? [])];
                        next[oIdx] = { ...next[oIdx], id: e.target.value, label: e.target.value };
                        return { ...cur, options: next };
                      })
                    }
                    className={`${inputCls} col-span-2 font-mono text-center`}
                  />
                  <input
                    type="text"
                    value={String(opt.text ?? "")}
                    onChange={(e) =>
                      updateSectionContentJson(idx, (cur) => {
                        const next = [...(cur.options ?? [])];
                        next[oIdx] = { ...next[oIdx], text: e.target.value };
                        return { ...cur, options: next };
                      })
                    }
                    placeholder="Nội dung phương án..."
                    className={`${inputCls} col-span-9`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSectionContentJson(idx, (cur) => ({
                        ...cur,
                        options: (cur.options ?? []).filter((_: unknown, oi: number) => oi !== oIdx),
                      }))
                    }
                    className="col-span-1 text-[#9E382E] hover:bg-[#F9E8E6] p-1 rounded cursor-pointer flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div>
            <label className={labelCls}>Giải thích đáp án</label>
            <textarea
              rows={2}
              value={String(data.explanation ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, explanation: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    if (sec.sectionType === "CALLOUT") {
      const bulletsText = Array.isArray(data.bullets) ? data.bullets.join("\n") : "";
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className={labelCls}>Kiểu hộp lưu ý</label>
              <select
                value={String(data.variant ?? "remember")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, variant: e.target.value }))
                }
                className={inputCls}
              >
                <option value="remember">Ghi nhớ (Remember)</option>
                <option value="tip">Mẹo làm bài (Tip)</option>
                <option value="warning">Cảnh báo lỗi sai (Warning)</option>
                <option value="real_world">Liên hệ thực tiễn</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Tiêu đề hộp lưu ý</label>
              <input
                type="text"
                value={String(data.title ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, title: e.target.value }))
                }
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Nội dung chính</label>
            <textarea
              rows={2}
              value={String(data.body ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, body: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Danh sách ý (mỗi dòng 1 ý)</label>
            <textarea
              rows={2}
              value={bulletsText}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  bullets: e.target.value
                    .split("\n")
                    .map((b) => b.trim())
                    .filter(Boolean),
                }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    if (sec.sectionType === "IMAGE" || sec.sectionType === "VIDEO") {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="md:col-span-2">
            <label className={labelCls}>URL {sec.sectionType === "IMAGE" ? "hình ảnh" : "video"}</label>
            <input
              type="text"
              value={String(data.url ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, url: e.target.value }))
              }
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>
              {sec.sectionType === "IMAGE" ? "Mô tả thay thế (alt)" : "Tiêu đề video"}
            </label>
            <input
              type="text"
              value={String(sec.sectionType === "IMAGE" ? data.alt ?? "" : data.title ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) =>
                  sec.sectionType === "IMAGE"
                    ? { ...cur, alt: e.target.value }
                    : { ...cur, title: e.target.value }
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Chú thích hiển thị</label>
            <input
              type="text"
              value={String(data.caption ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, caption: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    if (sec.sectionType === "EXAMPLE") {
      const givenText = Array.isArray(data.givenData) ? data.givenData.join("\n") : "";
      const steps: Array<Record<string, any>> = Array.isArray(data.steps) ? data.steps : [];
      return (
        <div className="space-y-2.5">
          <div>
            <label className={labelCls}>Tiêu đề ví dụ</label>
            <input
              type="text"
              value={String(data.problemTitle ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, problemTitle: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Đề bài ví dụ</label>
            <textarea
              rows={2}
              value={String(data.problemStatement ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, problemStatement: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Dữ kiện đã cho (mỗi dòng 1 dữ kiện)</label>
            <textarea
              rows={2}
              value={givenText}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  givenData: e.target.value
                    .split("\n")
                    .map((g) => g.trim())
                    .filter(Boolean),
                }))
              }
              className={inputCls}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={labelCls}>Các bước giải ({steps.length})</span>
              <button
                type="button"
                onClick={() =>
                  updateSectionContentJson(idx, (cur) => {
                    const prevSteps = Array.isArray(cur.steps) ? cur.steps : [];
                    return {
                      ...cur,
                      steps: [
                        ...prevSteps,
                        {
                          stepNumber: prevSteps.length + 1,
                          title: `Bước ${prevSteps.length + 1}`,
                          expression: "",
                          explanation: "",
                        },
                      ],
                    };
                  })
                }
                className="text-[11px] font-medium text-[#087D60] hover:underline whitespace-nowrap cursor-pointer"
              >
                + Thêm bước giải
              </button>
            </div>
            {steps.map((st, sIdx) => (
              <div
                key={sIdx}
                className="p-2.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-semibold text-[#087D60]">
                    Bước {sIdx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSectionContentJson(idx, (cur) => ({
                        ...cur,
                        steps: (cur.steps ?? [])
                          .filter((_: unknown, si: number) => si !== sIdx)
                          .map((item: any, ni: number) => ({ ...item, stepNumber: ni + 1 })),
                      }))
                    }
                    className="text-[#9E382E] hover:bg-[#F9E8E6] p-1 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="Tên bước"
                    value={String(st?.title ?? "")}
                    onChange={(e) =>
                      updateSectionContentJson(idx, (cur) => {
                        const next = [...(cur.steps ?? [])];
                        next[sIdx] = { ...next[sIdx], title: e.target.value };
                        return { ...cur, steps: next };
                      })
                    }
                    className={inputCls}
                  />
                  <input
                    type="text"
                    placeholder="Biểu thức / công thức"
                    value={String(st?.expression ?? "")}
                    onChange={(e) =>
                      updateSectionContentJson(idx, (cur) => {
                        const next = [...(cur.steps ?? [])];
                        next[sIdx] = { ...next[sIdx], expression: e.target.value };
                        return { ...cur, steps: next };
                      })
                    }
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Giải thích chi tiết bước này..."
                  value={String(st?.explanation ?? "")}
                  onChange={(e) =>
                    updateSectionContentJson(idx, (cur) => {
                      const next = [...(cur.steps ?? [])];
                      next[sIdx] = { ...next[sIdx], explanation: e.target.value };
                      return { ...cur, steps: next };
                    })
                  }
                  className={inputCls}
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className={labelCls}>Đáp án cuối cùng</label>
              <input
                type="text"
                value={String(data.finalAnswer ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, finalAnswer: e.target.value }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Lỗi sai thường gặp</label>
              <input
                type="text"
                value={String(data.commonMistake ?? "")}
                onChange={(e) =>
                  updateSectionContentJson(idx, (cur) => ({ ...cur, commonMistake: e.target.value }))
                }
                className={inputCls}
              />
            </div>
          </div>
        </div>
      );
    }

    if (sec.sectionType === "SUMMARY") {
      const takeawaysText = Array.isArray(data.keyTakeaways) ? data.keyTakeaways.join("\n") : "";
      return (
        <div className="space-y-2.5">
          <div>
            <label className={labelCls}>Tiêu đề tổng kết</label>
            <input
              type="text"
              value={String(data.heading ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, heading: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Điểm cốt lõi cần nhớ (mỗi dòng 1 ý)</label>
            <textarea
              rows={3}
              value={takeawaysText}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({
                  ...cur,
                  keyTakeaways: e.target.value
                    .split("\n")
                    .map((k) => k.trim())
                    .filter(Boolean),
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Định hướng bước tiếp theo</label>
            <input
              type="text"
              value={String(data.nextFocus ?? "")}
              onChange={(e) =>
                updateSectionContentJson(idx, (cur) => ({ ...cur, nextFocus: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      );
    }

    // INTERACTIVE fallback structured inputs
    return (
      <div className="space-y-2">
        <div>
          <label className={labelCls}>Hướng dẫn tương tác</label>
          <input
            type="text"
            value={String(data.instructions ?? "")}
            onChange={(e) =>
              updateSectionContentJson(idx, (cur) => ({ ...cur, instructions: e.target.value }))
            }
            className={inputCls}
          />
        </div>
        <textarea
          rows={6}
          value={sec.contentJsonText}
          onChange={(e) =>
            setSections((prev) =>
              prev.map((s, i) =>
                i === idx ? { ...s, contentJsonText: e.target.value } : s
              )
            )
          }
          className="w-full p-2.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] font-mono text-[11px] text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
        />
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#9E382E]/30 text-xs text-[#9E382E] dark:text-[#F09A91] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Lesson Inventory */}
        <div className="lg:col-span-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#087D60]" />
              <span className="tabular-nums">Bài học Tương tác ({lessons.length})</span>
            </h3>
            {canCreate && (
              <button
                type="button"
                onClick={startCreateLesson}
                className="px-2.5 py-1.5 rounded-lg bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Tạo bài</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm bài học, môn hoặc mã node..."
              className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={filterCurriculumId}
                onChange={(e) => setFilterCurriculumId(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] text-[#30342F] dark:text-[#F1EFE6]"
              >
                <option value="">Tất cả môn/lớp</option>
                {curricula.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subject} {c.grade}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] text-[#30342F] dark:text-[#F1EFE6]"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="draft">Bản nháp</option>
                <option value="in_review">Chờ kiểm duyệt</option>
                <option value="approved">Đã duyệt</option>
                <option value="published">Đã xuất bản</option>
                <option value="archived">Đã thu hồi</option>
              </select>
            </div>
          </div>

          {loadingList ? (
            <div className="py-6 text-center text-xs text-[#858579]">Đang tải danh sách bài học...</div>
          ) : lessons.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#858579] dark:text-[#9BA59B]">
              Chưa có bài học nào khớp bộ lọc.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto custom-scrollbar pr-1">
              {lessons.map((item) => {
                const active = item.id === selectedLessonId && !isCreatingNew;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => loadLessonDetail(item.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      active
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#858579] dark:text-[#9BA59B]">
                      <span>
                        {item.subject} {item.grade} · {item.knowledgeNodeCode}
                      </span>
                      <span className="font-semibold text-[#087D60] dark:text-[#55C7A6]">
                        {STATUS_LABELS[item.status]}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#858579]">
                      v{item.currentVersion} · {item.sectionsCount} sections
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Authoring Studio & Review Workflow */}
        <div className="lg:col-span-8 space-y-5">
          {!isCreatingNew && !selectedLessonId ? (
            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-10 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-[#087D60] mx-auto" />
              <p className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Chọn một bài học bên trái hoặc tạo bài học mới
              </p>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                Hỗ trợ đầy đủ 6 môn (Toán học, Vật lý, Hóa học, Sinh học, Tin học, Tiếng Anh) với trình soạn thảo block có cấu trúc.
              </p>
            </div>
          ) : loadingDetail ? (
            <div className="h-64 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] animate-pulse" />
          ) : (
            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-5">
              {/* Top Studio Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
                <div>
                  <div className="text-[11px] font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6]">
                    {isCreatingNew
                      ? "Tạo bài học mới"
                      : `${STATUS_LABELS[(lessonMeta?.status ?? "draft") as LessonPublicationStatus]} · v${lessonMeta?.currentVersion ?? 1}${
                          lessonMeta?.publishedVersion
                            ? ` (Đã xuất bản: v${lessonMeta.publishedVersion})`
                            : ""
                        }`}
                  </div>
                  <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                    {title || "Bài học chưa đặt tên"}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewMode((p) => !p)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      previewMode
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                        : "border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{previewMode ? "Quay lại trình soạn thảo" : "Xem trước giao diện học sinh"}</span>
                  </button>

                  {(isCreatingNew ? canCreate : canEdit) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSave}
                      className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? "Đang lưu..." : "Lưu bản nháp"}</span>
                    </button>
                  )}
                </div>
              </div>

              {previewMode ? (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#858579] dark:text-[#9BA59B]">
                    Bản xem trước trực tiếp bằng LessonRenderer ({parsedPreviewSections.length} section).
                  </div>
                  {parsedPreviewSections.map((sec) => (
                    <div key={sec.sectionKey} className="space-y-1.5">
                      <div className="text-[11px] font-mono text-[#087D60]">
                        {sec.sortOrder}. {sec.title} ({sec.sectionType})
                      </div>
                      <LessonRenderer section={sec} />
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {/* Metadata Fields */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {isCreatingNew && (
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-medium text-[#858579] mb-1">
                          Chủ đề kiến thức đích (Knowledge Node)
                        </label>
                        <select
                          value={selectedNodeId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setSelectedNodeId(id);
                            const matched = unauthoredNodes.find((n) => n.id === id);
                            if (matched && !title) setTitle(matched.title);
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                        >
                          <option value="">-- Chọn chủ đề chưa có bài học --</option>
                          {unauthoredNodes.map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.code} · {n.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-[#858579] mb-1">
                        Tiêu đề bài học
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-[#858579] mb-1">
                        Tóm tắt ngắn gọn
                      </label>
                      <textarea
                        rows={2}
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#858579] mb-1">
                        Thời lượng dự kiến (phút)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={300}
                        value={estimatedMinutes}
                        onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-mono tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#858579] mb-1">
                        Độ khó (1 - 5)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={difficultyLevel}
                        onChange={(e) => setDifficultyLevel(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-mono tabular-nums"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-[#858579] mb-1">
                        Mục tiêu bài học (mỗi dòng 1 mục tiêu)
                      </label>
                      <textarea
                        rows={3}
                        value={objectivesText}
                        onChange={(e) => setObjectivesText(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                      />
                    </div>
                  </div>

                  {/* Sections Editor */}
                  <div className="space-y-3 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] tabular-nums">
                        Các Section Nội dung ({sections.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {ALL_SECTION_TYPES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleAddSection(st)}
                            className="px-2 py-1 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-[10px] font-mono font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3 h-3 text-[#087D60]" />
                            <span>{st}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      {sections.map((sec, idx) => (
                        <div
                          key={sec.sectionKey}
                          className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#087D60]">
                                #{idx + 1}
                              </span>
                              <input
                                type="text"
                                value={sec.title}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s, i) =>
                                      i === idx ? { ...s, title: e.target.value } : s
                                    )
                                  )
                                }
                                placeholder="Tiêu đề section..."
                                className="flex-1 px-2.5 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium"
                              />
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setSections((prev) =>
                                    prev.map((s, i) =>
                                      i === idx
                                        ? {
                                            ...s,
                                            editorMode: s.editorMode === "form" ? "json" : "form",
                                          }
                                        : s
                                    )
                                  )
                                }
                                title="Chuyển chế độ Form / JSON"
                                className="px-2 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[10px] font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {sec.editorMode === "form" ? (
                                  <>
                                    <Code2 className="w-3 h-3 text-[#087D60]" />
                                    <span>JSON</span>
                                  </>
                                ) : (
                                  <>
                                    <LayoutList className="w-3 h-3 text-[#087D60]" />
                                    <span>Form</span>
                                  </>
                                )}
                              </button>

                              <select
                                value={sec.sectionType}
                                onChange={(e) => {
                                  const nextType = e.target.value as LessonSectionType;
                                  setSections((prev) =>
                                    prev.map((s, i) =>
                                      i === idx
                                        ? {
                                            ...s,
                                            sectionType: nextType,
                                            contentJsonText: JSON.stringify(
                                              SECTION_TYPE_TEMPLATES[nextType],
                                              null,
                                              2
                                            ),
                                          }
                                        : s
                                    )
                                  );
                                }}
                                className="px-2 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-mono"
                              >
                                {ALL_SECTION_TYPES.map((k) => (
                                  <option key={k} value={k}>
                                    {k}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSection(idx, -1)}
                                className="p-1 rounded border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === sections.length - 1}
                                onClick={() => moveSection(idx, 1)}
                                className="p-1 rounded border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSections((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 rounded text-[#9E382E] hover:bg-[#F9E8E6] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {renderStructuredBlockEditor(sec, idx)}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* RBAC Review & Publish Lifecycle Bar */}
                  {!isCreatingNew && selectedLessonId && (
                    <div className="p-4 rounded-xl bg-[#E4EEE9]/50 dark:bg-[#23382E]/60 border border-[#087D60]/30 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                        <ShieldCheck className="w-4 h-4 text-[#087D60]" />
                        <span>Quy trình Kiểm duyệt & Xuất bản (RBAC)</span>
                      </div>

                      <input
                        type="text"
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Ghi chú kiểm duyệt / lý do thay đổi trạng thái (không bắt buộc)..."
                        className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                      />

                      <div className="flex flex-wrap gap-2">
                        {canSubmitReview && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleWorkflowAction("submit_review")}
                            className="px-3 py-1.5 rounded-xl bg-[#244B3B] hover:bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Gửi kiểm duyệt</span>
                          </button>
                        )}

                        {canApprove && (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleWorkflowAction("approve")}
                              className="px-3 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Phê duyệt (Reviewer)</span>
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleWorkflowAction("request_changes")}
                              className="px-3 py-1.5 rounded-xl bg-[#F6EEDF] border border-[#DFC99B] text-[#7A5418] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Yêu cầu chỉnh sửa</span>
                            </button>
                          </>
                        )}

                        {canPublish && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleWorkflowAction("publish")}
                            className="px-3 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Xuất bản cho học sinh
                          </button>
                        )}

                        {canRevoke && lessonMeta?.status === "published" && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleWorkflowAction("revoke")}
                            className="px-3 py-1.5 rounded-xl bg-[#9E382E] hover:bg-[#7F2A22] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Thu hồi xuất bản
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Versions & Review Audit Trail */}
                  {!isCreatingNew && (versions.length > 0 || reviews.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-[#087D60]" />
                          <span className="tabular-nums">Lịch sử phiên bản bất biến ({versions.length})</span>
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                          {versions.map((v) => (
                            <div
                              key={v.id}
                              className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px]"
                            >
                              <div className="font-mono font-semibold text-[#087D60] tabular-nums">
                                v{v.versionNumber} · {v.statusAtSnapshot}
                              </div>
                              <div className="text-[#30342F] dark:text-[#E5E3DA]">
                                {v.changeSummary || v.title}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] tabular-nums">
                          Nhật ký kiểm duyệt ({reviews.length})
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                          {reviews.map((r) => (
                            <div
                              key={r.id}
                              className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px]"
                            >
                              <div className="font-mono font-semibold text-[#244B3B] dark:text-[#D5EBE1] tabular-nums">
                                {r.action} · {r.actorRole} (v{r.versionNumber})
                              </div>
                              {r.comment && (
                                <div className="text-[#858579] dark:text-[#9BA59B]">
                                  {r.comment}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
