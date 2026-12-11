import React, { useEffect, useState } from "react";
import { BookOpen, FolderTree, Plus, Trash2 } from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  ConfirmActionModal,
  StatusBadge,
} from "./AdminShared";

export default function AdminCurriculumSection({
  canManage,
  canDelete,
  refreshTick,
  onToast,
}: {
  canManage: boolean;
  canDelete: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [curricula, setCurricula] = useState<any[]>([]);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<string>("");
  const [nodes, setNodes] = useState<any[]>([]);
  const [nodesLoading, setNodesLoading] = useState(false);

  const [newNodeOpen, setNewNodeOpen] = useState(false);
  const [nodeForm, setNodeForm] = useState({
    code: "",
    title: "",
    node_type: "lesson",
    parent_id: "",
    difficulty_level: 2,
    summary: "",
  });

  const [confirmNodeDelete, setConfirmNodeDelete] = useState<any>(null);
  const [confirmCurriculumStatus, setConfirmCurriculumStatus] = useState<{
    curriculum: any;
    nextStatus: "draft" | "needs_review" | "verified";
  } | null>(null);

  const loadCurricula = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getCurriculumOverview();
      const list = data.curricula || [];
      setCurricula(list);
      if (!selectedCurriculumId && list.length > 0) {
        setSelectedCurriculumId(list[0].id);
      }
    } catch (err: any) {
      setError(err.message || "Không thể tải danh sách chương trình học.");
    } finally {
      setLoading(false);
    }
  };

  const loadNodes = async (cid: string) => {
    if (!cid) {
      setNodes([]);
      return;
    }
    setNodesLoading(true);
    try {
      const data = await adminApi.getCurriculumNodes(cid);
      setNodes(data.nodes || []);
    } catch (err: any) {
      onToast(err.message || "Không thể tải cây tri thức.");
    } finally {
      setNodesLoading(false);
    }
  };

  useEffect(() => {
    loadCurricula();
  }, [refreshTick]);

  useEffect(() => {
    if (selectedCurriculumId) {
      loadNodes(selectedCurriculumId);
    }
  }, [selectedCurriculumId, refreshTick]);

  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCurriculumId) return;
    try {
      await adminApi.createNode({
        curriculum_id: selectedCurriculumId,
        code: nodeForm.code.trim(),
        title: nodeForm.title.trim(),
        node_type: nodeForm.node_type,
        parent_id: nodeForm.parent_id || null,
        difficulty_level: Number(nodeForm.difficulty_level) || 2,
        summary: nodeForm.summary.trim() || null,
        verification_status: "needs_review",
      });
      onToast("Đã thêm đơn vị kiến thức mới.");
      setNewNodeOpen(false);
      setNodeForm({
        code: "",
        title: "",
        node_type: "lesson",
        parent_id: "",
        difficulty_level: 2,
        summary: "",
      });
      loadNodes(selectedCurriculumId);
      loadCurricula();
    } catch (err: any) {
      onToast(err.message || "Không thể tạo đơn vị kiến thức.");
    }
  };

  const selectedCurriculum = curricula.find((c) => c.id === selectedCurriculumId) || null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Quản lý Chương trình & Cây tri thức
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            Quản lý môn học, khối lớp, bộ sách GDPT 2018, chương/bài học và kiểm tra ràng buộc phụ thuộc.
          </p>
        </div>
        {canManage && selectedCurriculumId && (
          <button
            type="button"
            onClick={() => setNewNodeOpen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm đơn vị kiến thức</span>
          </button>
        )}
      </div>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={loadCurricula} />
      ) : curricula.length === 0 ? (
        <AdminEmptyState
          title="Chưa có chương trình học"
          description="Chưa tìm thấy khung chương trình nào trong cơ sở dữ liệu."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Curricula Selector List */}
          <div className="lg:col-span-4 space-y-2.5">
            {curricula.map((c) => {
              const active = c.id === selectedCurriculumId;
              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedCurriculumId(c.id)}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-colors space-y-2 ${
                    active
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]"
                      : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                        {c.title}
                      </p>
                      <p className="text-[11px] text-[#858579]">
                        {c.subject} · Lớp {c.grade} · {c.textbook_series}
                      </p>
                    </div>
                    <StatusBadge
                      status={c.verification_status || "verified"}
                      label={c.verification_status || "verified"}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#858579] tabular-nums">
                    <span>
                      {c.node_stats?.chapters ?? 0} chương · {c.node_stats?.lessons ?? 0} bài học
                    </span>
                    {canManage && active && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmCurriculumStatus({
                            curriculum: c,
                            nextStatus:
                              c.verification_status === "verified" ? "needs_review" : "verified",
                          });
                        }}
                        className="text-[11px] font-medium text-[#087D60] hover:underline cursor-pointer"
                      >
                        {c.verification_status === "verified" ? "Chuyển duyệt lại" : "Phê duyệt công bố"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Knowledge Nodes Panel */}
          <div className="lg:col-span-8 space-y-3">
            {newNodeOpen && (
              <form
                onSubmit={handleCreateNode}
                className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60]/40 space-y-3"
              >
                <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Thêm chương / bài học mới vào &ldquo;{selectedCurriculum?.title}&rdquo;
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    required
                    value={nodeForm.code}
                    onChange={(e) => setNodeForm({ ...nodeForm, code: e.target.value })}
                    placeholder="Mã (VD: VL10-C2-B4)"
                    className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                  />
                  <input
                    required
                    value={nodeForm.title}
                    onChange={(e) => setNodeForm({ ...nodeForm, title: e.target.value })}
                    placeholder="Tiêu đề bài học / chuyên đề"
                    className="sm:col-span-2 px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={nodeForm.node_type}
                    onChange={(e) => setNodeForm({ ...nodeForm, node_type: e.target.value })}
                    className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                  >
                    <option value="chapter">Chương (Chapter)</option>
                    <option value="lesson">Bài học (Lesson)</option>
                    <option value="topic">Chủ đề (Topic)</option>
                    <option value="concept">Khái niệm (Concept)</option>
                  </select>
                  <select
                    value={nodeForm.parent_id}
                    onChange={(e) => setNodeForm({ ...nodeForm, parent_id: e.target.value })}
                    className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                  >
                    <option value="">Không có mục cha (Gốc)</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.code} — {n.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={nodeForm.difficulty_level}
                    onChange={(e) =>
                      setNodeForm({ ...nodeForm, difficulty_level: Number(e.target.value) })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                  >
                    <option value={1}>Độ khó 1 (Cơ bản)</option>
                    <option value={2}>Độ khó 2 (Thông hiểu)</option>
                    <option value={3}>Độ khó 3 (Vận dụng)</option>
                    <option value={4}>Độ khó 4 (Nâng cao)</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={nodeForm.summary}
                  onChange={(e) => setNodeForm({ ...nodeForm, summary: e.target.value })}
                  placeholder="Tóm tắt trọng tâm kiến thức..."
                  className="w-full px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewNodeOpen(false)}
                    className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium cursor-pointer"
                  >
                    Lưu đơn vị kiến thức
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                  <FolderTree className="w-4 h-4 text-[#087D60]" />
                  Cây đơn vị kiến thức ({nodes.length})
                </span>
                <span className="text-[11px] text-[#858579]">
                  {selectedCurriculum?.curriculum_framework || "GDPT 2018"}
                </span>
              </div>

              {nodesLoading ? (
                <AdminLoadingState label="Đang tải đơn vị kiến thức..." />
              ) : nodes.length === 0 ? (
                <AdminEmptyState
                  title="Chưa có bài học nào"
                  description="Thêm chương và bài học đầu tiên cho chương trình này."
                />
              ) : (
                <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] max-h-[540px] overflow-y-auto custom-scrollbar">
                  {nodes.map((node) => (
                    <div
                      key={node.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-semibold text-[#087D60] dark:text-[#55C7A6]">
                            {node.code}
                          </span>
                          <span className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                            {node.title}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]">
                            {node.node_type}
                          </span>
                        </div>
                        {node.summary && (
                          <p className="text-[11px] text-[#858579] truncate mt-0.5">{node.summary}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge
                          status={node.verification_status || "needs_review"}
                          label={node.verification_status || "needs_review"}
                        />
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmNodeDelete(node)}
                            title="Kiểm tra ràng buộc và xóa/ẩn"
                            className="p-1.5 rounded-lg text-[#858579] hover:text-[#9E382E] hover:bg-[#F9E8E6] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmNodeDelete)}
        title="Xóa / Ẩn đơn vị kiến thức"
        message={
          confirmNodeDelete
            ? `Hệ thống sẽ kiểm tra các câu hỏi, tài liệu và hồ sơ năng lực đang tham chiếu tới "${confirmNodeDelete.title}" trước khi vô hiệu hóa.`
            : ""
        }
        confirmLabel="Thực hiện kiểm tra & ẩn"
        tone="danger"
        onCancel={() => setConfirmNodeDelete(null)}
        onConfirm={async () => {
          if (!confirmNodeDelete) return;
          try {
            await adminApi.deleteNodeSafely(confirmNodeDelete.id);
            onToast(`Đã ẩn đơn vị kiến thức "${confirmNodeDelete.title}".`);
            setConfirmNodeDelete(null);
            loadNodes(selectedCurriculumId);
            loadCurricula();
          } catch (err: any) {
            onToast(err.message);
            setConfirmNodeDelete(null);
          }
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmCurriculumStatus)}
        title="Cập nhật trạng thái công bố chương trình"
        message={
          confirmCurriculumStatus
            ? `Chuyển trạng thái xác minh của "${confirmCurriculumStatus.curriculum.title}" sang "${confirmCurriculumStatus.nextStatus}"?`
            : ""
        }
        confirmLabel="Xác nhận"
        onCancel={() => setConfirmCurriculumStatus(null)}
        onConfirm={async () => {
          if (!confirmCurriculumStatus) return;
          try {
            await adminApi.updateCurriculum(confirmCurriculumStatus.curriculum.id, {
              verification_status: confirmCurriculumStatus.nextStatus,
            });
            onToast("Đã cập nhật trạng thái chương trình học.");
            setConfirmCurriculumStatus(null);
            loadCurricula();
          } catch (err: any) {
            onToast(err.message);
            setConfirmCurriculumStatus(null);
          }
        }}
      />
    </div>
  );
}
