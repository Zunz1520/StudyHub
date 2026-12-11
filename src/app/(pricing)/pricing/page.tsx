import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Plus,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../../contexts/AuthContext";
import {
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanCatalogItem,
} from "../../../data/DemoSubscriptionService";
import { localDataProvider } from "../../../data/LocalDataProvider";
import type {
  DemoFamilySubProfile,
  DemoSubscriptionState,
  SubscriptionTierId,
} from "../../../data/demoTypes";

export default function PricingPage() {
  const { isDemoMode, refreshDemoProfile } = useAuth();
  const [subState, setSubState] = useState<DemoSubscriptionState | null>(null);
  const [familyProfiles, setFamilyProfiles] = useState<DemoFamilySubProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("demo-profile-main");
  const [parentReport, setParentReport] = useState<Awaited<
    ReturnType<typeof localDataProvider.getFamilyParentReport>
  > | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanCatalogItem | null>(
    null
  );
  const [processingCheckout, setProcessingCheckout] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [newProfileName, setNewProfileName] = useState("");
  const [newProfileGrade, setNewProfileGrade] = useState(9);
  const [newProfileSubject, setNewProfileSubject] = useState("Toán học");
  const [addingProfile, setAddingProfile] = useState(false);

  const loadSubscriptionData = async () => {
    const [st, profiles, active, report] = await Promise.all([
      localDataProvider.getSubscriptionState(),
      localDataProvider.listFamilyProfiles(),
      localDataProvider.getActiveProfile(),
      localDataProvider.getFamilyParentReport(),
    ]);
    setSubState(st);
    setFamilyProfiles(profiles);
    setActiveProfileId(active.id);
    setParentReport(report);
  };

  useEffect(() => {
    loadSubscriptionData();
  }, [isDemoMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleSimulateOutcome = async (
    outcome: "payment_success" | "payment_cancelled"
  ) => {
    if (!checkoutPlan) return;
    setProcessingCheckout(true);
    try {
      const res = await localDataProvider.simulateSubscriptionCheckout({
        targetTier: checkoutPlan.id,
        outcome,
      });
      setSubState(res.state);
      setCheckoutPlan(null);
      await loadSubscriptionData();
      if (outcome === "payment_success") {
        showToast(`Đã kích hoạt mô phỏng gói ${checkoutPlan.name} thành công!`);
      } else {
        showToast("Đã ghi nhận hủy thanh toán mô phỏng — gói hiện tại được giữ nguyên.");
      }
    } finally {
      setProcessingCheckout(false);
    }
  };

  const handleSwitchProfile = async (profileId: string) => {
    await localDataProvider.switchActiveProfile(profileId);
    await refreshDemoProfile();
    await loadSubscriptionData();
    showToast("Đã chuyển hồ sơ học sinh đang học.");
  };

  const handleAddFamilyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim() || addingProfile) return;
    setAddingProfile(true);
    try {
      await localDataProvider.addFamilyProfile({
        fullName: newProfileName.trim(),
        grade: newProfileGrade,
        preferredSubject: newProfileSubject,
      });
      setNewProfileName("");
      await loadSubscriptionData();
      showToast("Đã thêm hồ sơ học sinh mới vào gói Family.");
    } catch (err: any) {
      showToast(err?.message || "Không thể thêm hồ sơ.");
    } finally {
      setAddingProfile(false);
    }
  };

  const activeTier: SubscriptionTierId = subState?.activeTier ?? "FREE";

  return (
    <div className="flex-1 overflow-y-auto bg-[#F5F3E8] dark:bg-[#141A16] p-4 sm:p-6 lg:p-8 custom-scrollbar">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <header className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
                <Crown className="w-4 h-4" />
                <span>Gói học & Mô phỏng nâng cấp (Demo Mode)</span>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Chọn gói StudyHub phù hợp mục tiêu của bạn
              </h1>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-2xl leading-relaxed">
                Học tập 6 môn GDPT 2018 cốt lõi luôn miễn phí. Các gói Plus, Pro và Family mở khóa AI tóm tắt tài liệu, tạo đề luyện, phân tích nâng cao và bảng theo dõi phụ huynh (mô phỏng thanh toán — không thu thẻ thật).
              </p>
            </div>

            <div className="px-4 py-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 text-right shrink-0">
              <div className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
                Gói đang hoạt động
              </div>
              <div className="font-serif text-lg font-bold text-[#244B3B] dark:text-[#F1EFE6]">
                StudyHub {activeTier}
              </div>
              <div className="text-[11px] font-mono text-[#087D60] dark:text-[#55C7A6]">
                {subState?.billingCycleLabel ?? "Miễn phí"}
              </div>
            </div>
          </div>

          {toast && (
            <div className="p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/35 text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>{toast}</span>
            </div>
          )}
        </header>

        {/* 4 Tier Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrent = plan.id === activeTier;
            return (
              <div
                key={plan.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
                  isCurrent
                    ? "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#087D60] ring-1 ring-[#087D60]/40"
                    : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730]"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      {plan.name}
                    </h2>
                    {isCurrent ? (
                      <span className="text-[11px] font-mono font-semibold text-[#087D60] dark:text-[#55C7A6]">
                        Đang dùng
                      </span>
                    ) : (
                      plan.badgeLabel && (
                        <span className="text-[11px] font-semibold text-[#9A6B21] dark:text-[#E9BE73]">
                          {plan.badgeLabel}
                        </span>
                      )
                    )}
                  </div>

                  <div>
                    <div className="font-mono tabular-nums text-2xl font-bold text-[#30342F] dark:text-[#F1EFE6]">
                      {plan.priceLabel}
                    </div>
                    <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-1">
                      {plan.tagline}
                    </p>
                  </div>

                  <div className="text-[11px] font-mono text-[#087D60] dark:text-[#55C7A6] pt-1 border-t border-[#E7E5DB] dark:border-[#2B3730]">
                    {plan.dailyAiLimitLabel} · {plan.maxProfiles} hồ sơ
                  </div>

                  <ul className="space-y-2 pt-1">
                    {plan.features.map((feat, i) => (
                      <li
                        key={i}
                        className="text-xs text-[#30342F] dark:text-[#E5E3DA] flex items-start gap-2"
                      >
                        <Check className="w-3.5 h-3.5 text-[#087D60] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => setCheckoutPlan(plan)}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    isCurrent
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] cursor-default"
                      : "bg-[#087D60] hover:bg-[#244B3B] text-white"
                  }`}
                >
                  {isCurrent
                    ? "Gói hiện tại"
                    : plan.priceVnd === 0
                      ? "Chuyển về gói Free"
                      : `Nâng cấp lên ${plan.id}`}
                </button>
              </div>
            );
          })}
        </section>

        {/* Feature Comparison Matrix */}
        <section className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 sm:p-6 space-y-4 overflow-x-auto">
          <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Bảng so sánh quyền lợi chi tiết
          </h3>
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead>
              <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]">
                <th className="py-2.5 pr-4 font-medium">Tính năng</th>
                <th className="py-2.5 px-3 font-medium">FREE (0đ)</th>
                <th className="py-2.5 px-3 font-medium">PLUS (39k)</th>
                <th className="py-2.5 px-3 font-medium">PRO (69k)</th>
                <th className="py-2.5 pl-3 font-medium">FAMILY (99k)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] text-[#30342F] dark:text-[#E5E3DA]">
              <tr>
                <td className="py-2.5 pr-4 font-medium">Kho bài học 6 môn GDPT 2018 & Pomodoro</td>
                <td className="py-2.5 px-3 text-[#087D60]">Đầy đủ</td>
                <td className="py-2.5 px-3 text-[#087D60]">Đầy đủ</td>
                <td className="py-2.5 px-3 text-[#087D60]">Đầy đủ</td>
                <td className="py-2.5 pl-3 text-[#087D60]">Đầy đủ</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">AI Tutor tóm tắt tài liệu & Tạo đề trắc nghiệm</td>
                <td className="py-2.5 px-3 text-[#858579]">—</td>
                <td className="py-2.5 px-3 text-[#087D60]">Có</td>
                <td className="py-2.5 px-3 text-[#087D60]">Có</td>
                <td className="py-2.5 pl-3 text-[#087D60]">Có</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">AI Tutor không giới hạn & Phân tích nâng cao</td>
                <td className="py-2.5 px-3 text-[#858579]">15 lượt/ngày</td>
                <td className="py-2.5 px-3 text-[#858579]">60 lượt/ngày</td>
                <td className="py-2.5 px-3 text-[#087D60]">Không giới hạn</td>
                <td className="py-2.5 pl-3 text-[#087D60]">Không giới hạn</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">Số hồ sơ học sinh & Parent Dashboard</td>
                <td className="py-2.5 px-3">1 hồ sơ</td>
                <td className="py-2.5 px-3">1 hồ sơ</td>
                <td className="py-2.5 px-3">1 hồ sơ</td>
                <td className="py-2.5 pl-3 text-[#087D60] font-semibold">
                  Tối đa 3 hồ sơ + Báo cáo phụ huynh
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* FAMILY TIER: Multi-Profile Switcher & Parent Dashboard */}
        {activeTier === "FAMILY" && (
          <section className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60]/40 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#087D60]" />
                  <span>Gói Family · Quản lý 3 hồ sơ & Parent Dashboard</span>
                </h3>
                <p className="text-xs text-[#858579]">
                  Chuyển đổi hồ sơ đang học hoặc theo dõi tổng hợp tiến độ từng thành viên trong gia đình.
                </p>
              </div>
              {parentReport && (
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                  <span>Hồ sơ: {parentReport.totalProfiles}/3</span>
                  <span>Tổng giờ học: {parentReport.totalStudyMinutes} phút</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {familyProfiles.map((prof) => {
                const isSelected = prof.id === activeProfileId;
                const memberReport = parentReport?.members.find(
                  (m) => m.profile.id === prof.id
                );
                return (
                  <div
                    key={prof.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      isSelected
                        ? "bg-[#E4EEE9]/70 dark:bg-[#23382E] border-[#087D60]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                          {prof.fullName}
                        </h4>
                        <p className="text-[11px] font-mono text-[#858579]">
                          Lớp {prof.grade} · Trọng tâm {prof.preferredSubject}
                        </p>
                      </div>
                      {isSelected && (
                        <UserCheck className="w-4 h-4 text-[#087D60] shrink-0" />
                      )}
                    </div>

                    {memberReport && (
                      <div className="space-y-1 text-xs text-[#30342F] dark:text-[#E5E3DA]">
                        <div className="flex justify-between font-mono tabular-nums text-[11px]">
                          <span>Thời gian học:</span>
                          <span>{memberReport.studyMinutes} phút</span>
                        </div>
                        <div className="flex justify-between font-mono tabular-nums text-[11px]">
                          <span>Bài hoàn thành:</span>
                          <span>{memberReport.completedLessonsCount} bài</span>
                        </div>
                        <div className="flex justify-between font-mono tabular-nums text-[11px]">
                          <span>Điểm TB chẩn đoán:</span>
                          <span>
                            {memberReport.averageScorePercent !== null
                              ? `${memberReport.averageScorePercent}%`
                              : "Chưa làm bài"}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#858579] pt-1">
                          {memberReport.needsAttentionNote}
                        </p>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isSelected}
                      onClick={() => handleSwitchProfile(prof.id)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                        isSelected
                          ? "bg-[#087D60] text-white cursor-default"
                          : "bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-[#244B3B] dark:text-[#F1EFE6]"
                      }`}
                    >
                      {isSelected ? "Đang hoạt động" : "Chuyển sang hồ sơ này"}
                    </button>
                  </div>
                );
              })}

              {familyProfiles.length < 3 && (
                <form
                  onSubmit={handleAddFamilyProfile}
                  className="p-4 rounded-xl border border-dashed border-[#087D60]/40 bg-[#F5F3E8]/60 dark:bg-[#141A16]/60 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] inline-flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#087D60]" />
                    <span>Thêm hồ sơ học sinh ({familyProfiles.length}/3)</span>
                  </div>
                  <input
                    type="text"
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder="Họ tên học sinh..."
                    className="w-full px-3 py-2 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newProfileGrade}
                      onChange={(e) => setNewProfileGrade(Number(e.target.value))}
                      className="px-2.5 py-2 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                    >
                      {[6, 7, 8, 9, 10, 11, 12].map((g) => (
                        <option key={g} value={g}>
                          Lớp {g}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newProfileSubject}
                      onChange={(e) => setNewProfileSubject(e.target.value)}
                      className="px-2.5 py-2 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                    >
                      {["Toán học", "Vật lý", "Hóa học", "Sinh học", "Tin học", "Tiếng Anh"].map(
                        (s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={addingProfile || !newProfileName.trim()}
                    className="w-full py-2 rounded-lg bg-[#244B3B] hover:bg-[#087D60] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                  >
                    Thêm thành viên
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {/* Simulated Checkout History */}
        {subState && subState.transactions.length > 0 && (
          <section className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
            <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Lịch sử giao dịch mô phỏng (Demo)
            </h3>
            <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {subState.transactions.slice(0, 6).map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      Gói StudyHub {tx.tier}
                    </span>
                    <span className="text-[#858579] ml-2">
                      · {tx.paymentMethodLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span>{tx.amountVnd.toLocaleString("vi-VN")}đ</span>
                    <span
                      className={
                        tx.outcome === "payment_success"
                          ? "text-[#087D60]"
                          : "text-[#9E382E]"
                      }
                    >
                      {tx.outcome === "payment_success"
                        ? "Thành công (Mô phỏng)"
                        : "Đã hủy"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Simulated Checkout Modal (NO real credit card fields) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#087D60]">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Thanh toán mô phỏng Demo</span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] mt-0.5">
                  {checkoutPlan.name} · {checkoutPlan.priceLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] text-[#858579] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#E5E3DA] space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                <ShieldCheck className="w-4 h-4 text-[#087D60]" />
                <span>Không thu thập số thẻ hay giao dịch tiền thật</span>
              </div>
              <p className="text-[#858579] leading-relaxed">
                Đây là luồng mô phỏng thanh toán phục vụ trải nghiệm Demo Mode. Bạn có thể chọn giả lập thành công để mở khóa tính năng gói ngay lập tức, hoặc hủy để kiểm tra luồng từ chối.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                disabled={processingCheckout}
                onClick={() => handleSimulateOutcome("payment_success")}
                className="w-full py-2.5 px-4 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Mô phỏng thanh toán thành công (payment_success)</span>
              </button>
              <button
                type="button"
                disabled={processingCheckout}
                onClick={() => handleSimulateOutcome("payment_cancelled")}
                className="w-full py-2.5 px-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <AlertCircle className="w-4 h-4 text-[#9E382E]" />
                <span>Giả lập hủy thanh toán (payment_cancelled)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
