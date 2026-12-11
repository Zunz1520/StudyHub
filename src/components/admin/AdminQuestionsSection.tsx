import React, { useEffect, useState } from "react";
import { Check, Eye, Plus, Search, Send, X } from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  ConfirmActionModal,
  StatusBadge,
} from "./AdminShared";

export default function AdminQuestionsSection({
  canCreate,
  canApprove,
  refreshTick,
  onToast,
}: {
  canCreate: boolean;
  canApprove: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [originFilter, setOriginFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  const [curricula, setCurricula] = useState<any[]>([]);
  const [nodes, setNodes] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    curriculum_id: "",
    knowledge_node_id: "",
    question_type: "single_choice" as "single_choice" | "multiple_choice" | "true_false" | "short_answer",
    cognitive_level: "comprehension" as "recognition" | "comprehension" | "application" | "high_application",
    difficulty_level: 2,
    origin_type: "manual" as "manual" | "curriculum_import" | "ai_generated",
    prompt: "",
    source_reference: "",
    explanation: "",
    optA: "",
    optB: "",
    optC: "",
    optD: "",
    correctLabel: "A",
  });

  const [detailData, setDetailData] = useState<any>(null);
  const [confirmReview, setConfirmReview] = useState<{
    question: any;
    decision: "approve" | "reject" | "publish" | "unpublish";
  } | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, cRes] = await Promise.all([
        adminApi.listQuestions({
          search,
          reviewStatus: reviewFilter,
          originType: originFilter,
          page,
          pageSize: 15,
        }),
        curricula.length === 0 ? adminApi.getCurriculumOverview().catch(() => null) : Promise.resolve(null),
      ]);
      setQuestions(qRes.questions || []);
      setTotal(qRes.total || 0);
      if (cRes?.curricula) {
        setCurricula(cRes.curricula);
        if (cRes.curricula.length > 0 && !form.curriculum_id) {
          const firstId = cRes.curricula[0].id;
          setForm((prev) => ({ ...prev, curriculum_id: firstId }));
          const nRes = await adminApi.getCurriculumNodes(firstId).catch(() => null);
          if (nRes?.nodes) {
            setNodes(nRes.nodes);
            if (nRes.nodes.length > 0) {
              setForm((prev) => ({ ...prev, knowledge_node_id: nRes.nodes[0].id }));
            }
          }
        }
      }
    } catch (err: any) {
      setError(err.message || "Không thể tải ngân hàng câu hỏi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [reviewFilter, originFilter, page, refreshTick]);

  const handleCurriculumSelect = async (cid: string) => {
    setForm((prev) => ({ ...prev, curriculum_id: cid, knowledge_node_id: "" }));
    const nRes = await adminApi.getCurriculumNodes(cid).catch(() => null);
    const list = nRes?.nodes || [];
    setNodes(list);
    if (list.length > 0) {
      setForm((prev) => ({ ...prev, knowledge_node_id: list[0].id }));
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const options =
        form.question_type === "short_answer"
          ? []
          : [
              { option_label: "A", option_text: form.optA, is_correct: form.correctLabel === "A" },
              { option_label: "B", option_text: form.optB, is_correct: form.correctLabel === "B" },
              { option_label: "C", option_text: form.optC, is_correct: form.correctLabel === "C" },
              { option_label: "D", option_text: form.optD, is_correct: form.correctLabel === "D" },
            ].filter((o) => o.option_text.trim().length > 0);

      await adminApi.createQuestion({
        curriculum_id: form.curriculum_id,
        knowledge_node_id: form.knowledge_node_id,
        question_type: form.question_type,
        cognitive_level: form.cognitive_level,
        difficulty_level: form.difficulty_level,
        origin_type: form.origin_type,
        prompt: form.prompt,
        source_reference: form.source_reference || null,
        explanation: form.explanation,
        options,
      });
      onToast(
        form.origin_type === "ai_generated"
          ? "Đã lưu câu hỏi nguồn AI ở trạng thái nháp chờ duyệt."
          : "Đã tạo câu hỏi mới vào ngân hàng."
      );
      setCreateOpen(false);
      setForm((prev) => ({ ...prev, prompt: "", explanation: "", optA: "", optB: "", optC: "", optD: "" }));
      load();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Quản lý Ngân hàng Câu hỏi & Phê duyệt
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            Quản lý câu hỏi chuẩn hóa, đáp án cách ly phía máy chủ, theo dõi phiên bản và kiểm duyệt nguồn AI.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo câu hỏi mới
          </button>
        )}
      </div>

      {createOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60]/40 space-y-3"
        >
          <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Soạn câu hỏi mới (Đáp án chỉ lưu tại máy chủ)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              required
              value={form.curriculum_id}
              onChange={(e) => handleCurriculumSelect(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              {curricula.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <select
              required
              value={form.knowledge_node_id}
              onChange={(e) => setForm({ ...form, knowledge_node_id: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.code} — {n.title}
                </option>
              ))}
            </select>
            <select
              value={form.origin_type}
              onChange={(e) => setForm({ ...form, origin_type: e.target.value as any })}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              <option value="manual">Nguồn: Biên soạn thủ công</option>
              <option value="curriculum_import">Nguồn: Nhập từ SGK</option>
              <option value="ai_generated">Nguồn: AI tạo (Bắt buộc nháp)</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={form.prompt}
            onChange={(e) => setForm({ ...form, prompt: e.target.value })}
            placeholder="Nội dung đề bài..."
            className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
          />
          {form.question_type !== "short_answer" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={form.optA}
                onChange={(e) => setForm({ ...form, optA: e.target.value })}
                placeholder="Đáp án A"
                className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
              />
              <input
                value={form.optB}
                onChange={(e) => setForm({ ...form, optB: e.target.value })}
                placeholder="Đáp án B"
                className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
              />
              <input
                value={form.optC}
                onChange={(e) => setForm({ ...form, optC: e.target.value })}
                placeholder="Đáp án C"
                className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
              />
              <input
                value={form.optD}
                onChange={(e) => setForm({ ...form, optD: e.target.value })}
                placeholder="Đáp án D"
                className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={form.correctLabel}
              onChange={(e) => setForm({ ...form, correctLabel: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
            >
              <option value="A">Đáp án đúng: A</option>
              <option value="B">Đáp án đúng: B</option>
              <option value="C">Đáp án đúng: C</option>
              <option value="D">Đáp án đúng: D</option>
            </select>
            <input
              value={form.source_reference}
              onChange={(e) => setForm({ ...form, source_reference: e.target.value })}
              placeholder="Nguồn SGK / Trang tham chiếu"
              className="sm:col-span-2 px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
            />
          </div>
          <input
            value={form.explanation}
            onChange={(e) => setForm({ ...form, explanation: e.target.value })}
            placeholder="Lời giải chi tiết (hiển thị sau khi nộp bài)..."
            className="w-full px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium cursor-pointer"
            >
              Lưu vào ngân hàng
            </button>
          </div>
        </form>
      )}

      {/* Search Toolbar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          load();
        }}
        className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nội dung câu hỏi..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
          />
        </div>
        <select
          value={reviewFilter}
          onChange={(e) => {
            setReviewFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
        >
          <option value="all">Mọi trạng thái</option>
          <option value="published">Đang phát hành</option>
          <option value="draft">Bản nháp (Draft)</option>
          <option value="needs_review">Chờ kiểm duyệt</option>
          <option value="verified">Đã duyệt</option>
          <option value="rejected">Từ chối</option>
        </select>
        <select
          value={originFilter}
          onChange={(e) => {
            setOriginFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
        >
          <option value="all">Mọi nguồn</option>
          <option value="manual">Biên soạn thủ công</option>
          <option value="curriculum_import">Nhập từ chương trình</option>
          <option value="ai_generated">AI tạo</option>
        </select>
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium cursor-pointer"
        >
          Tìm
        </button>
      </form>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : questions.length === 0 ? (
        <AdminEmptyState
          title="Chưa có câu hỏi nào khớp bộ lọc"
          description="Thử đặt lại bộ lọc hoặc tạo câu hỏi mới cho Vật lý 10."
        />
      ) : (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                  <th className="py-2.5 px-4 font-medium">Nội dung câu hỏi</th>
                  <th className="py-2.5 px-3 font-medium">Chủ đề / Nguồn</th>
                  <th className="py-2.5 px-3 font-medium">Kiểm duyệt</th>
                  <th className="py-2.5 px-3 font-medium">Phát hành</th>
                  <th className="py-2.5 px-4 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {questions.map((q) => (
                  <tr key={q.id} className="hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40">
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-medium text-[#30342F] dark:text-[#F1EFE6] line-clamp-2">
                        {q.prompt}
                      </p>
                      <p className="text-[11px] text-[#858579] mt-0.5 tabular-nums">
                        {q.question_type} · {q.cognitive_level} · v{q.version || 1}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-[11px]">
                      <p className="font-medium">{q.knowledge_node?.code || "—"}</p>
                      <p className="text-[#858579]">{q.origin_type || "manual"}</p>
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        status={q.review_status || "needs_review"}
                        label={q.review_status || "needs_review"}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        status={q.is_published ? "published" : "draft"}
                        label={q.is_published ? "Công khai" : "Nháp nội bộ"}
                      />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const detail = await adminApi.getQuestionDetail(q.id);
                            setDetailData(detail);
                          } catch (err: any) {
                            onToast(err.message);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] text-[11px] inline-flex items-center gap-1 hover:bg-[#E4EEE9] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Chi tiết
                      </button>
                      {canApprove && !q.is_published && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmReview({ question: q, decision: "publish" })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#E4EEE9] text-[#244B3B] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          Phát hành
                        </button>
                      )}
                      {canApprove && q.is_published && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmReview({ question: q, decision: "unpublish" })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#F6EEDF] text-[#7A5418] text-[11px] font-medium cursor-pointer"
                        >
                          Gỡ phát hành
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between text-[11px] text-[#858579] tabular-nums">
            <span>Tổng {total} câu hỏi</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <span>Trang {page}</span>
              <button
                type="button"
                disabled={page * 15 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}

      {detailData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] p-5 space-y-3 custom-scrollbar">
            <div className="flex items-start justify-between border-b border-[#E7E5DB] pb-2.5">
              <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Chi tiết câu hỏi (v{detailData.question?.version || 1})
              </h3>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="p-1 text-[#858579] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
              {detailData.question?.prompt}
            </p>
            <div className="space-y-1.5">
              {(detailData.options || []).map((opt: any) => {
                const isCorrect =
                  detailData.answerKey?.correct_option_id === opt.id ||
                  (detailData.answerKey?.correct_option_ids || []).includes(opt.id);
                return (
                  <div
                    key={opt.id}
                    className={`p-2 rounded-xl border text-xs flex items-center justify-between ${
                      isCorrect
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB]"
                    }`}
                  >
                    <span>
                      <strong>{opt.option_label}.</strong> {opt.option_text}
                    </span>
                    {isCorrect && <Check className="w-3.5 h-3.5 text-[#087D60]" />}
                  </div>
                );
              })}
            </div>
            {detailData.answerKey?.explanation && (
              <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] text-xs">
                <p className="text-[11px] font-semibold text-[#087D60] mb-1">Giải thích đáp án:</p>
                <p>{detailData.answerKey.explanation}</p>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmReview)}
        title="Xác nhận duyệt / phát hành câu hỏi"
        message={
          confirmReview
            ? `Thực hiện hành động "${confirmReview.decision}" đối với câu hỏi này?`
            : ""
        }
        confirmLabel="Xác nhận"
        requireReason
        onCancel={() => setConfirmReview(null)}
        onConfirm={async (note) => {
          if (!confirmReview) return;
          try {
            await adminApi.reviewQuestion(
              confirmReview.question.id,
              confirmReview.decision,
              note
            );
            onToast("Đã cập nhật trạng thái câu hỏi.");
            setConfirmReview(null);
            load();
          } catch (err: any) {
            onToast(err.message);
            setConfirmReview(null);
          }
        }}
      />
    </div>
  );
}
