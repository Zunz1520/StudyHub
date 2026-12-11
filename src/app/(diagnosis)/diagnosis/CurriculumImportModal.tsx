import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { apiFetch } from "../../../lib/apiClient";
import type {
  Curriculum,
  CurriculumImportConfirmPayload,
  CurriculumImportPreviewPayload,
} from "../../../types/diagnosis";

interface CurriculumImportModalProps {
  curriculum: Curriculum;
  onClose: () => void;
  onImported: () => void;
}

const SAMPLE_JSON = JSON.stringify(
  {
    nodes: [
      {
        code: "VL10-DEMO-T1",
        title: "Chủ đề mẫu: Phân tích lực và tổng hợp lực",
        node_type: "topic",
        parent_code: "VL10-C3-B13",
        sort_order: 10,
        description: "Chủ đề minh họa nhập từ JSON.",
        difficulty_level: 2,
        cognitive_levels: ["recognition", "comprehension", "application"],
        prerequisite_codes: ["VL10-C2-B08"],
        learning_objectives: [
          {
            description: "Áp dụng quy tắc hình bình hành để tổng hợp hai lực đồng quy.",
            action_verb: "Vận dụng",
            cognitive_level: "application",
            assessment_criteria: ["Vẽ đúng vectơ hợp lực", "Tính đúng độ lớn hợp lực"],
          },
        ],
        source_reference: "SGK Vật lý 10 KNTT, Bài 13",
      },
    ],
  },
  null,
  2
);

const SAMPLE_CSV = [
  "code,title,node_type,parent_code,sort_order,description,difficulty_level,cognitive_levels,prerequisite_codes,learning_objectives,source_reference",
  '"VL10-DEMO-T1","Chủ đề mẫu: Phân tích lực",topic,VL10-C3-B13,10,"Mô tả chủ đề mẫu",2,"recognition;comprehension","VL10-C2-B08","Vận dụng quy tắc hình bình hành tổng hợp lực","SGK Vật lý 10 KNTT"',
].join("\n");

export default function CurriculumImportModal({
  curriculum,
  onClose,
  onImported,
}: CurriculumImportModalProps) {
  const [sourceFormat, setSourceFormat] = useState<"json" | "csv">("json");
  const [rawContent, setRawContent] = useState<string>(SAMPLE_JSON);
  const [defaultStatus, setDefaultStatus] = useState<"needs_review" | "draft">(
    "needs_review"
  );
  const [preview, setPreview] = useState<CurriculumImportPreviewPayload | null>(
    null
  );
  const [confirmed, setConfirmed] = useState<boolean>(false);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [committing, setCommitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CurriculumImportConfirmPayload | null>(
    null
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.name.toLowerCase().endsWith(".csv")) {
      setSourceFormat("csv");
    } else if (file.name.toLowerCase().endsWith(".json")) {
      setSourceFormat("json");
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawContent(reader.result);
        setPreview(null);
        setConfirmed(false);
        setError(null);
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const downloadSample = (fmt: "json" | "csv") => {
    const content = fmt === "json" ? SAMPLE_JSON : `\uFEFF${SAMPLE_CSV}`;
    const blob = new Blob([content], {
      type: fmt === "json" ? "application/json" : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `studyhub-curriculum-template.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runPreview = async () => {
    setLoadingPreview(true);
    setError(null);
    setResult(null);
    setConfirmed(false);

    try {
      const data = await apiFetch<CurriculumImportPreviewPayload>(
        `/api/diagnosis/curricula/${curriculum.id}/import/preview`,
        {
          method: "POST",
          body: JSON.stringify({
            source_format: sourceFormat,
            raw_content: rawContent,
            default_verification_status: defaultStatus,
          }),
          defaultErrorMessage: "Không thể kiểm tra tệp nhập.",
        }
      );

      setPreview(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi xem trước dữ liệu."
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const runConfirmImport = async () => {
    if (!preview?.valid || !confirmed) return;

    setCommitting(true);
    setError(null);

    try {
      const data = await apiFetch<CurriculumImportConfirmPayload>(
        `/api/diagnosis/curricula/${curriculum.id}/import/confirm`,
        {
          method: "POST",
          body: JSON.stringify({
            source_format: sourceFormat,
            raw_content: rawContent,
            default_verification_status: defaultStatus,
            confirmed: true,
          }),
          defaultErrorMessage: "Không thể lưu dữ liệu nhập.",
        }
      );

      setResult(data);
      onImported();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu dữ liệu."
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#244B3B]/35 dark:bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-[#087D60] shrink-0" />
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
              Nhập dữ liệu chương trình: {curriculum.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#858579] hover:bg-[#F3F1E6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
          <div className="p-3 rounded-xl bg-[#F6EEDF] border border-[#DFC99B] text-xs text-[#7A5418] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Quy tắc an toàn &amp; kiểm duyệt học liệu</p>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                Dữ liệu nhập sẽ được kiểm tra trùng mã, nút cha hợp lệ và chống vòng lặp trước khi ghi. Mọi nút nhập vào chỉ được gán trạng thái{" "}
                <span className="font-mono font-semibold">needs_review</span> hoặc{" "}
                <span className="font-mono font-semibold">draft</span>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSourceFormat("json");
                  setRawContent(SAMPLE_JSON);
                  setPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  sourceFormat === "json"
                    ? "bg-[#087D60] text-white border-[#087D60]"
                    : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                }`}
              >
                JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceFormat("csv");
                  setRawContent(SAMPLE_CSV);
                  setPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  sourceFormat === "csv"
                    ? "bg-[#087D60] text-white border-[#087D60]"
                    : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                }`}
              >
                CSV (UTF-8)
              </button>

              <select
                value={defaultStatus}
                onChange={(e) =>
                  setDefaultStatus(e.target.value as "needs_review" | "draft")
                }
                className="px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
              >
                <option value="needs_review">Trạng thái: Cần rà soát</option>
                <option value="draft">Trạng thái: Bản nháp</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadSample(sourceFormat)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải mẫu {sourceFormat.toUpperCase()}</span>
              </button>

              <label className="px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Chọn tệp</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <textarea
            rows={8}
            value={rawContent}
            onChange={(e) => {
              setRawContent(e.target.value);
              setPreview(null);
              setConfirmed(false);
            }}
            className="w-full p-3 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] font-mono text-[11px] text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          />

          {error && (
            <div className="p-3 rounded-xl bg-[#F9E8E6] border border-[#E8C5C0] text-xs text-[#9E382E] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="p-3.5 rounded-xl bg-[#E4EEE9] border border-[#087D60]/25 text-xs text-[#244B3B] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Nhập dữ liệu thành công</p>
                <p className="mt-0.5">
                  Đã tạo mới <span className="font-mono font-bold">{result.created_count}</span> nút, cập nhật{" "}
                  <span className="font-mono font-bold">{result.updated_count}</span> nút (trạng thái{" "}
                  <span className="font-mono">{result.verification_status}</span>).
                </p>
              </div>
            </div>
          )}

          {preview && (
            <div className="space-y-3 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Tổng: {preview.summary.total_rows} dòng
                  </span>
                  <span className="text-[#087D60] font-semibold">
                    Thêm mới: {preview.summary.new_nodes}
                  </span>
                  <span className="text-[#244B3B] font-semibold">
                    Cập nhật: {preview.summary.updated_nodes}
                  </span>
                  <span
                    className={`font-semibold ${
                      preview.summary.error_count > 0 ? "text-[#9E382E]" : "text-[#858579]"
                    }`}
                  >
                    Lỗi: {preview.summary.error_count}
                  </span>
                </div>
                <span
                  className={`font-semibold ${
                    preview.valid ? "text-[#087D60]" : "text-[#9E382E]"
                  }`}
                >
                  {preview.valid ? "Hợp lệ — sẵn sàng nhập" : "Có lỗi cần khắc phục"}
                </span>
              </div>

              {preview.errors.length > 0 && (
                <ul className="p-3 rounded-xl bg-[#F9E8E6] text-xs text-[#9E382E] space-y-1">
                  {preview.errors.map((errMsg, idx) => (
                    <li key={idx}>· {errMsg}</li>
                  ))}
                </ul>
              )}

              <div className="max-h-48 overflow-y-auto border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl divide-y divide-[#E7E5DB] dark:divide-[#2B3730] text-xs">
                {preview.rows.map((row) => (
                  <div
                    key={`${row.rowNumber}-${row.code}`}
                    className="p-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#858579]">
                          #{row.rowNumber} · {row.code || "(trống)"}
                        </span>
                        <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                          {row.title}
                        </span>
                      </div>
                      {row.errors.length > 0 && (
                        <p className="text-[11px] text-[#9E382E] mt-0.5">
                          {row.errors.join(" · ")}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        row.status === "error"
                          ? "text-[#9E382E]"
                          : row.status === "update"
                            ? "text-[#244B3B]"
                            : "text-[#087D60]"
                      }`}
                    >
                      {row.status === "error"
                        ? "Lỗi"
                        : row.status === "update"
                          ? "Cập nhật"
                          : "Mới"}
                    </span>
                  </div>
                ))}
              </div>

              {preview.valid && !result && (
                <label className="flex items-start gap-2 text-xs text-[#30342F] dark:text-[#F1EFE6] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[#087D60]"
                  />
                  <span>
                    Tôi xác nhận nhập {preview.summary.total_rows} nút kiến thức vào chương trình{" "}
                    <span className="font-semibold">{curriculum.title}</span> ở trạng thái{" "}
                    <span className="font-mono">{defaultStatus}</span> (không xóa dữ liệu hiện có).
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F3F1E6] cursor-pointer"
          >
            Đóng
          </button>

          <button
            type="button"
            onClick={runPreview}
            disabled={loadingPreview || !rawContent.trim()}
            className="px-4 py-2 rounded-xl border border-[#087D60]/30 bg-[#E4EEE9] hover:bg-[#d5e6dd] text-[#244B3B] text-xs font-medium flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loadingPreview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Kiểm tra &amp; Xem trước</span>
          </button>

          <button
            type="button"
            onClick={runConfirmImport}
            disabled={!preview?.valid || !confirmed || committing || Boolean(result)}
            className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-40 text-white text-xs font-medium flex items-center gap-2 cursor-pointer"
          >
            {committing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận nhập dữ liệu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
