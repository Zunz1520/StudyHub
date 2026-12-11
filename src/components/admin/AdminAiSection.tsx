import React, { useEffect, useState } from "react";
import { Bot, CheckCircle2, KeyRound, Plus, RotateCcw } from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import {
  AdminErrorState,
  AdminLoadingState,
  ConfirmActionModal,
  StatusBadge,
  formatViDateTime,
} from "./AdminShared";

export default function AdminAiSection({
  canManagePrompts,
  canManageConfig,
  refreshTick,
  onToast,
}: {
  canManagePrompts: boolean;
  canManageConfig: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const [newPromptOpen, setNewPromptOpen] = useState(false);
  const [promptTitle, setPromptTitle] = useState("");
  const [promptDesc, setPromptDesc] = useState("");
  const [promptText, setPromptText] = useState("");
  const [confirmActivatePrompt, setConfirmActivatePrompt] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getAiOverview();
      setData(res);
    } catch (err: any) {
      setError(err.message || "Không thể tải trung tâm cấu hình AI.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const toggleSetting = async (key: string, value: boolean) => {
    try {
      await adminApi.updateAiSettings({ [key]: value });
      onToast(`Đã cập nhật thiết lập "${key}".`);
      load();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleCreatePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createAiPrompt({
        title: promptTitle,
        description: promptDesc,
        system_prompt: promptText,
        activate_immediately: false,
      });
      onToast("Đã lưu phiên bản System Prompt mới.");
      setNewPromptOpen(false);
      setPromptTitle("");
      setPromptDesc("");
      setPromptText("");
      load();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
          Trung tâm Quản lý AI & Prompt Governance
        </h2>
        <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
          Giám sát model, chỉ số Hybrid RAG, quản lý phiên bản System Prompt và bật/tắt tính năng an toàn (không hiển thị bí mật).
        </p>
      </div>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Model & Secret-Safe Config */}
            <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
              <div className="flex items-center justify-between border-b border-[#E7E5DB] pb-2">
                <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-[#087D60]" />
                  Cấu hình Mô hình & Khóa
                </span>
                <StatusBadge
                  status={data.settings?.gemini_key_configured ? "healthy" : "unavailable"}
                  label={data.settings?.gemini_key_configured ? "Key đã nạp" : "Thiếu Key"}
                />
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#858579]">Provider:</span>
                  <span className="font-medium uppercase">{data.settings?.active_provider}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#858579]">Chat Model:</span>
                  <span className="font-mono text-[11px]">{data.settings?.chat_model}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#858579]">Embedding Model:</span>
                  <span className="font-mono text-[11px]">{data.settings?.embedding_model}</span>
                </div>
                <div className="flex justify-between items-center pt-1 text-[11px] text-[#858579]">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> Bí mật máy chủ:
                  </span>
                  <span>Được bảo vệ tuyệt đối</span>
                </div>
              </div>
            </div>

            {/* Feature Switches */}
            <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
              <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] border-b border-[#E7E5DB] pb-2">
                Điều khiển Tính năng AI
              </p>
              {(
                [
                  { key: "rag_enabled", label: "Hybrid RAG (Tài liệu đã duyệt)" },
                  { key: "tutor_enabled", label: "AI Tutor (Gia sư học tập)" },
                  { key: "socratic_enabled", label: "Chế độ Socratic (Gợi mở)" },
                  { key: "practice_enabled", label: "Sinh câu hỏi luyện tập nhanh" },
                ] as const
              ).map((item) => {
                const enabled = Boolean(data.settings?.[item.key]);
                return (
                  <div key={item.key} className="flex items-center justify-between text-xs py-1">
                    <span>{item.label}</span>
                    <button
                      type="button"
                      disabled={!canManageConfig}
                      onClick={() => toggleSetting(item.key, !enabled)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                        enabled
                          ? "bg-[#E4EEE9] text-[#244B3B]"
                          : "bg-[#F5F3E8] text-[#858579] border border-[#E7E5DB]"
                      }`}
                    >
                      {enabled ? "Đang bật" : "Đang tắt"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Usage & RAG Metrics */}
            <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
              <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] border-b border-[#E7E5DB] pb-2">
                Chỉ số Vận hành & RAG
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div className="p-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                  <p className="text-[10px] text-[#858579]">Hội thoại AI</p>
                  <p className="font-mono font-semibold">{data.usage?.conversationsCount ?? 0}</p>
                </div>
                <div className="p-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                  <p className="text-[10px] text-[#858579]">Tin nhắn AI</p>
                  <p className="font-mono font-semibold">{data.usage?.messagesCount ?? 0}</p>
                </div>
                <div className="p-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                  <p className="text-[10px] text-[#858579]">Chunk hợp lệ</p>
                  <p className="font-mono font-semibold text-[#087D60]">
                    {data.ragStats?.completedChunks ?? 0}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                  <p className="text-[10px] text-[#858579]">Chunk lỗi / thu hồi</p>
                  <p className="font-mono font-semibold text-[#9E382E]">
                    {(data.ragStats?.failedChunks ?? 0) + (data.ragStats?.revokedChunks ?? 0)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Prompt Versions */}
          <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Quản lý Phiên bản System Prompt ({data.prompts?.length || 0})
              </span>
              {canManagePrompts && (
                <button
                  type="button"
                  onClick={() => setNewPromptOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tạo phiên bản Prompt
                </button>
              )}
            </div>

            {newPromptOpen && (
              <form onSubmit={handleCreatePrompt} className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    required
                    value={promptTitle}
                    onChange={(e) => setPromptTitle(e.target.value)}
                    placeholder="Tên phiên bản (VD: Physics 10 Socratic Strict)"
                    className="px-3 py-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] text-xs"
                  />
                  <input
                    value={promptDesc}
                    onChange={(e) => setPromptDesc(e.target.value)}
                    placeholder="Mô tả thay đổi..."
                    className="px-3 py-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] text-xs"
                  />
                </div>
                <textarea
                  required
                  rows={4}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="Nội dung System Prompt chuẩn sư phạm StudyHub..."
                  className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] text-xs font-mono"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewPromptOpen(false)}
                    className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium cursor-pointer"
                  >
                    Lưu nháp
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {(data.prompts || []).map((p: any) => (
                <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#087D60]">
                        v{p.version_number}
                      </span>
                      <span className="text-xs font-semibold">
                        {p.title || `Prompt v${p.version_number}`}
                      </span>
                      {p.is_active && <StatusBadge status="active" label="Đang kích hoạt" />}
                    </div>
                    <p className="text-[11px] text-[#858579] truncate mt-0.5">{p.system_prompt}</p>
                    <p className="text-[10px] text-[#858579] tabular-nums">
                      Tạo lúc: {formatViDateTime(p.created_at)}
                    </p>
                  </div>
                  {canManagePrompts && !p.is_active && (
                    <button
                      type="button"
                      onClick={() => setConfirmActivatePrompt(p)}
                      className="px-3 py-1.5 rounded-xl border border-[#087D60] text-[#087D60] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#E4EEE9] cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Kích hoạt / Rollback
                    </button>
                  )}
                  {p.is_active && (
                    <span className="text-[11px] text-[#087D60] inline-flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đang chạy
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}

      <ConfirmActionModal
        open={Boolean(confirmActivatePrompt)}
        title="Kích hoạt / Rollback System Prompt"
        message={
          confirmActivatePrompt
            ? `Chuyển System Prompt đang chạy sang phiên bản v${confirmActivatePrompt.version_number} (${confirmActivatePrompt.title || "Mặc định"})?`
            : ""
        }
        confirmLabel="Kích hoạt ngay"
        onCancel={() => setConfirmActivatePrompt(null)}
        onConfirm={async () => {
          if (!confirmActivatePrompt) return;
          try {
            await adminApi.activateAiPrompt(confirmActivatePrompt.id);
            onToast(`Đã kích hoạt Prompt v${confirmActivatePrompt.version_number}.`);
            setConfirmActivatePrompt(null);
            load();
          } catch (err: any) {
            onToast(err.message);
            setConfirmActivatePrompt(null);
          }
        }}
      />
    </div>
  );
}
