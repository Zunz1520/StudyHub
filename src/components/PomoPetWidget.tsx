import React, { useState, useEffect } from "react";
import { Sparkles, Edit2, Check, Info, Gift, Sprout } from "lucide-react";
import { motion } from "motion/react";
import confetti from "canvas-confetti";
import { dbService, Profile } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { localDataProvider } from "../data/LocalDataProvider";

interface PomoPetWidgetProps {
  profile: Profile;
  onProfileUpdate: (updated: Profile) => void;
}

export default function PomoPetWidget({ profile, onProfileUpdate }: PomoPetWidgetProps) {
  const { isDemoMode, refreshDemoProfile } = useAuth();
  const [isEditingName, setIsEditingName] = useState<boolean>(false);
  const [tempName, setTempName] = useState<string>(profile.pet_name);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isFeeding, setIsFeeding] = useState<boolean>(false);
  const [petNotice, setPetNotice] = useState<string | null>(null);

  useEffect(() => {
    setTempName(profile.pet_name);
  }, [profile.pet_name]);

  const getPetEvolution = (petLevel: number) => {
    if (petLevel === 1) {
      return {
        stage: "Hạt mầm Khởi đầu",
        emoji: "🥚",
        description: "Hoàn thành phiên tập trung hoặc nhiệm vụ để ươm mầm tri thức.",
        animation: {
          rotate: [-4, 4, -4],
          x: [-1, 1, -1],
        },
        transition: {
          repeat: Infinity,
          duration: 1.8,
          ease: "easeInOut" as any,
        },
        style: "text-5xl cursor-help select-none",
      };
    } else if (petLevel === 2) {
      return {
        stage: "Chồi non Sơ sinh",
        emoji: "🐣",
        description: "Bạn đồng hành đã nở và đang lớn lên theo từng giờ tự học của bạn.",
        animation: {
          y: [0, -8, 0],
        },
        transition: {
          repeat: Infinity,
          duration: 1.4,
          ease: "easeInOut" as any,
        },
        style: "text-5xl select-none",
      };
    } else {
      const isDragon = petLevel % 2 === 0;
      return {
        stage: isDragon ? `Linh thú Rồng Học giả (Cấp ${petLevel})` : `Mèo Thư viện (Cấp ${petLevel})`,
        emoji: isDragon ? "🐉" : "🐱",
        description: "Trạng thái trưởng thành bền vững — ghi nhận kỷ luật học tập đều đặn.",
        animation: {
          scale: [1, 1.04, 1],
        },
        transition: {
          repeat: Infinity,
          duration: 2.2,
          ease: "easeInOut" as any,
        },
        style: "text-6xl select-none",
      };
    }
  };

  const petInfo = getPetEvolution(profile.pet_level);

  const handleSaveName = async () => {
    if (!tempName.trim() || isSaving) return;
    setIsSaving(true);
    setPetNotice(null);
    try {
      if (isDemoMode) {
        const updatedDemo = await localDataProvider.updateDemoPetName(tempName.trim());
        await refreshDemoProfile();
        onProfileUpdate({
          ...profile,
          pet_name: updatedDemo.petName ?? tempName.trim(),
        });
        setIsEditingName(false);
        return;
      }
      const updatedProfile = {
        ...profile,
        pet_name: tempName.trim(),
      };
      await dbService.saveProfile(updatedProfile);
      onProfileUpdate(updatedProfile);
      setIsEditingName(false);
    } catch (err) {
      setPetNotice(
        err instanceof Error ? err.message : "Không thể lưu tên bạn đồng hành."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleFeedPet = async () => {
    if (isFeeding) return;
    setIsFeeding(true);
    setPetNotice(null);
    try {
      if (isDemoMode) {
        const res = await localDataProvider.feedDemoPet(15);
        await refreshDemoProfile();
        onProfileUpdate({
          ...profile,
          xp: res.profile.xp,
          level: res.profile.level,
          pet_xp: res.profile.petXp,
          pet_level: res.profile.petLevel,
        });
        if (res.petLevelUp) {
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.65 },
            colors: ["#087D60", "#244B3B", "#C29B47", "#E4EEE9"],
          });
        } else {
          confetti({
            particleCount: 18,
            spread: 35,
            origin: { y: 0.75 },
            colors: ["#087D60", "#8BB8A4", "#DFC99B"],
          });
        }
        return;
      }
      const result = await dbService.addXp(15);
      if (result.updatedProfile) {
        onProfileUpdate(result.updatedProfile);
      }

      if (result.petLevelUp) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.65 },
          colors: ["#087D60", "#244B3B", "#C29B47", "#E4EEE9"],
        });
      } else if (result.updatedProfile) {
        confetti({
          particleCount: 18,
          spread: 35,
          origin: { y: 0.75 },
          colors: ["#087D60", "#8BB8A4", "#DFC99B"],
        });
      }
    } catch (err) {
      setPetNotice(
        err instanceof Error ? err.message : "Không thể cộng XP cho PomoPet."
      );
    } finally {
      setIsFeeding(false);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] text-[#30342F] dark:text-[#F1EFE6] border border-[#E7E5DB] dark:border-[#2B3730] shadow-[0_1px_2px_rgba(36,75,59,0.04)]">
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <Sprout className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
          <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            Bạn đồng hành PomoPet
          </h2>
        </div>
        <span className="text-[11px] font-mono tabular-nums font-semibold px-2.5 py-0.5 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#BCE2D1]">
          Cấp {profile.pet_level}
        </span>
      </div>

      <div className="flex flex-col items-center justify-center py-3">
        <div className="relative h-24 w-24 rounded-full bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-center mb-3">
          {profile.pet_level >= 3 && (
            <Sparkles className="w-3.5 h-3.5 text-[#087D60] absolute top-2 right-2 opacity-70" />
          )}
          <motion.span
            animate={petInfo.animation}
            transition={petInfo.transition}
            className={petInfo.style}
          >
            {petInfo.emoji}
          </motion.span>
        </div>

        <div className="flex items-center gap-1.5 mb-1.5 h-7">
          {isEditingName ? (
            <div className="flex items-center gap-1 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg p-1">
              <input
                type="text"
                maxLength={14}
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                className="bg-transparent text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none w-24 px-1.5"
                placeholder="Đặt tên..."
              />
              <button
                onClick={handleSaveName}
                disabled={isSaving}
                className="p-1 rounded bg-[#087D60] hover:bg-[#244B3B] text-white transition-colors cursor-pointer"
                title="Lưu tên"
              >
                <Check className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <>
              <h3 className="text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                {profile.pet_name}
              </h3>
              <button
                onClick={() => setIsEditingName(true)}
                className="p-1 text-[#858579] hover:text-[#087D60] transition-colors cursor-pointer"
                title="Đổi tên"
              >
                <Edit2 className="w-3 h-3" />
              </button>
            </>
          )}
        </div>

        <span className="text-[11px] font-medium text-[#244B3B] dark:text-[#BCE2D1] px-2.5 py-0.5 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] mb-2.5">
          {petInfo.stage}
        </span>

        <p className="text-xs text-[#858579] dark:text-[#9BA59B] text-center max-w-[250px] leading-relaxed mb-4">
          {petInfo.description}
        </p>

        <div className="w-full bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] p-3 rounded-xl space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="text-[#858579] dark:text-[#9BA59B]">Tiến độ tiến hóa</span>
            <span className="text-[#087D60] dark:text-[#55C7A6] font-semibold font-mono tabular-nums">
              {profile.pet_xp}/100 XP
            </span>
          </div>

          <div className="w-full h-2 bg-[#E4EEE9] dark:bg-[#23382E] rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-[#087D60] dark:bg-[#17A17D] rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, profile.pet_xp)}%` }}
              transition={{ duration: 0.45 }}
            />
          </div>
        </div>

        <button
          onClick={handleFeedPet}
          disabled={isFeeding}
          className="mt-3.5 w-full py-2 px-3 rounded-xl bg-[#E4EEE9] hover:bg-[#d5e6dd] disabled:opacity-50 dark:bg-[#23382E] dark:hover:bg-[#2d473b] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Gift className="w-3.5 h-3.5" />
          <span>{isFeeding ? "Đang cập nhật..." : "Thưởng hạt học tập (+15 XP)"}</span>
        </button>

        {petNotice && (
          <p className="mt-2 text-[11px] text-[#9E382E] dark:text-[#F0ABA4] text-center">
            {petNotice}
          </p>
        )}
      </div>

      <div className="mt-3 p-2.5 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] flex gap-2 text-[11px] text-[#858579] dark:text-[#9BA59B] items-start">
        <Info className="w-3.5 h-3.5 text-[#087D60] shrink-0 mt-0.5" />
        <span className="leading-relaxed">
          Hoàn thành phiên Pomodoro (+25 XP) và danh sách việc cần làm (+10 XP) để tăng cấp nhanh hơn.
        </span>
      </div>
    </div>
  );
}
