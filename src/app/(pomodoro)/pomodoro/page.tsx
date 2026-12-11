"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Coffee,
  Flame,
  Volume2,
  VolumeX,
  Music,
  Award,
  History,
  Keyboard,
  Bell,
  Clock,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { dbService, Profile } from "../../../lib/supabase";
import { studentApi } from "../../../lib/studentApi";
import { localDataProvider } from "../../../data/LocalDataProvider";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import PomoPetWidget from "../../../components/PomoPetWidget";
import { EditorialCard, EditorialBadge } from "../../../components/ui/EditorialPrimitives";

const POMODORO_SUBJECTS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

interface StudySession {
  id: string;
  mode: "pomodoro" | "short_break" | "long_break";
  subject?: string;
  completedAt: string;
  durationMinutes: number;
  xpGained: number;
  notes?: string;
}

interface PomodoroPageProps {
  profile?: Profile;
  onProfileUpdate?: (updated: Profile) => void;
  onOpenAuth?: () => void;
}

export default function PomodoroPage({
  profile: globalProfile,
  onProfileUpdate,
  onOpenAuth,
}: PomodoroPageProps) {
  const {
    status: authStatus,
    mode: authMode,
    user: authUser,
    profile: authProfile,
    isDemoMode,
    supabaseConfigured,
    sessionEpoch,
    updateProfileLocally,
    refreshDemoProfile,
  } = useAuth();
  const effectiveProfile = authProfile ?? globalProfile ?? null;
  const scopeUserId = authUser?.id ?? effectiveProfile?.id ?? null;

  const [mode, setMode] = useState<"pomodoro" | "short_break" | "long_break">("pomodoro");
  const [selectedSubject, setSelectedSubject] = useState<string>("Toán học");
  const [timeLeft, setTimeLeft] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const [customNotes, setCustomNotes] = useState("");

  const [localProfile, setLocalProfile] = useState<Profile | null>(null);
  const [xp, setXp] = useState(0);
  const [streak, setStreak] = useState(0);
  const [sessionsToday, setSessionsToday] = useState<StudySession[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [ambientSound, setAmbientSound] = useState<"none" | "white" | "brown" | "rain" | "meditation">("none");
  const [ambientVolume, setAmbientVolume] = useState(0.5);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const noiseGainRef = useRef<GainNode | null>(null);

  const oscNodesRef = useRef<OscillatorNode[]>([]);
  const droneGainRef = useRef<GainNode | null>(null);
  const lfoNodeRef = useRef<OscillatorNode | null>(null);

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const DURATIONS = {
    pomodoro: 25 * 60,
    short_break: 5 * 60,
    long_break: 15 * 60,
  };

  useEffect(() => {
    setSyncError(null);
    if (effectiveProfile) {
      setLocalProfile(effectiveProfile);
      setXp(effectiveProfile.xp ?? 0);
      setStreak(effectiveProfile.current_streak ?? 0);
    } else {
      setLocalProfile(null);
      setXp(0);
      setStreak(0);
    }

    const scopedSessions = dbService.getPomodoroSessions<StudySession>(scopeUserId);
    setSessionsToday(scopedSessions);

    return () => {
      stopTimer();
      stopAmbientSound();
    };
  }, [effectiveProfile, scopeUserId, sessionEpoch]);

  const saveStatsToStorage = (sessions: StudySession[]) => {
    try {
      dbService.savePomodoroSessions(sessions, scopeUserId);
    } catch (e) {
      console.error("Failed to save scoped Pomodoro sessions:", e);
    }
  };

  useEffect(() => {
    if (isActive) {
      intervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            handleSessionComplete();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      stopTimer();
    }

    return () => stopTimer();
  }, [isActive, mode]);

  useEffect(() => {
    setTimeLeft(DURATIONS[mode]);
    setIsActive(false);
  }, [mode]);

  const stopTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const toggleTimer = () => {
    initAudioCtx();
    setIsActive(!isActive);
  };

  const resetTimer = () => {
    setIsActive(false);
    setTimeLeft(DURATIONS[mode]);
  };

  const initAudioCtx = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
  };

  const playChime = (forcePlay = false) => {
    if (!soundEnabled && !forcePlay) return;
    try {
      initAudioCtx();
      const ctx = audioCtxRef.current!;
      const now = ctx.currentTime;

      const frequencies = [523.25, 659.25, 783.99, 1046.5];
      frequencies.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);

        gainNode.gain.setValueAtTime(0, now + idx * 0.1);
        gainNode.gain.linearRampToValueAtTime(0.15, now + idx * 0.1 + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 1.5);

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);

        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 1.6);
      });
    } catch (e) {
      console.error("Web Audio notification failed:", e);
    }
  };

  const stopAmbientSound = () => {
    if (noiseSourceRef.current) {
      try {
        noiseSourceRef.current.stop();
      } catch (_e) {}
      noiseSourceRef.current.disconnect();
      noiseSourceRef.current = null;
    }
    if (noiseGainRef.current) {
      noiseGainRef.current.disconnect();
      noiseGainRef.current = null;
    }

    oscNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
      } catch (_e) {}
      osc.disconnect();
    });
    oscNodesRef.current = [];

    if (lfoNodeRef.current) {
      try {
        lfoNodeRef.current.stop();
      } catch (_e) {}
      lfoNodeRef.current.disconnect();
      lfoNodeRef.current = null;
    }
    if (droneGainRef.current) {
      droneGainRef.current.disconnect();
      droneGainRef.current = null;
    }
  };

  const startAmbientSound = (type: typeof ambientSound) => {
    stopAmbientSound();
    if (type === "none") return;

    try {
      initAudioCtx();
      const ctx = audioCtxRef.current!;
      const sampleRate = ctx.sampleRate;
      const bufferSize = sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
      const data = buffer.getChannelData(0);

      if (type === "white") {
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } else if (type === "brown") {
        let lastOut = 0.0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.5;
        }
      } else if (type === "rain") {
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          data[i] *= 0.11;
          b6 = white * 0.115926;
        }
      }

      if (type === "white" || type === "brown" || type === "rain") {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const gainNode = ctx.createGain();
        gainNode.gain.value = ambientVolume * 0.35;

        if (type === "rain") {
          const filter = ctx.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(1200, ctx.currentTime);
          source.connect(filter);
          filter.connect(gainNode);
        } else {
          source.connect(gainNode);
        }

        gainNode.connect(ctx.destination);
        source.start(0);

        noiseSourceRef.current = source;
        noiseGainRef.current = gainNode;
      } else if (type === "meditation") {
        const notes = [87.31, 110.0, 130.81, 164.81];
        const droneGain = ctx.createGain();
        droneGain.gain.value = ambientVolume * 0.15;

        notes.forEach((freq) => {
          const osc = ctx.createOscillator();
          const oscGain = ctx.createGain();

          osc.type = "triangle";
          osc.frequency.value = freq;
          osc.detune.value = Math.random() * 8 - 4;

          oscGain.gain.value = 0.25;
          osc.connect(oscGain);
          oscGain.connect(droneGain);

          osc.start(0);
          oscNodesRef.current.push(osc);
        });

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 400;
        filter.Q.value = 1;

        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();

        lfo.frequency.value = 0.08;
        lfoGain.gain.value = 150;

        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);

        droneGain.connect(filter);
        filter.connect(ctx.destination);

        lfo.start(0);
        lfoNodeRef.current = lfo;
        droneGainRef.current = droneGain;
      }
    } catch (e) {
      console.error("Synthesizer failed to start:", e);
    }
  };

  useEffect(() => {
    if (noiseGainRef.current) {
      noiseGainRef.current.gain.value = ambientVolume * 0.35;
    }
    if (droneGainRef.current) {
      droneGainRef.current.gain.value = ambientVolume * 0.15;
    }
  }, [ambientVolume]);

  const handleAmbientSoundChange = (type: typeof ambientSound) => {
    setAmbientSound(type);
    startAmbientSound(type);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        toggleTimer();
      } else if (e.code === "Escape") {
        e.preventDefault();
        resetTimer();
      } else if (e.key === "p" || e.key === "P") {
        setMode("pomodoro");
      } else if (e.key === "s" || e.key === "S") {
        setMode("short_break");
      } else if (e.key === "l" || e.key === "L") {
        setMode("long_break");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive]);

  const handleSessionComplete = () => {
    stopTimer();
    setIsActive(false);

    playChime();

    confetti({
      particleCount: 110,
      spread: 75,
      origin: { y: 0.65 },
      colors: ["#087D60", "#244B3B", "#B47B2B", "#E4EEE9"],
    });

    const durationMinutes = Math.round(DURATIONS[mode] / 60);
    const xpGained = mode === "pomodoro" ? 25 : 5;
    const sessionId = crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).substring(2, 9);
    setSyncError(null);

    const newSession: StudySession = {
      id: sessionId,
      mode: mode,
      subject: selectedSubject,
      completedAt: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      durationMinutes: durationMinutes,
      xpGained: xpGained,
      notes:
        mode === "pomodoro"
          ? customNotes.trim() || `Hoàn thành phiên tập trung (${selectedSubject})`
          : "Phiên nghỉ ngơi",
    };

    const updatedSessions = [newSession, ...sessionsToday];
    setSessionsToday(updatedSessions);
    setCustomNotes("");
    saveStatsToStorage(updatedSessions);

    if (isDemoMode) {
      (async () => {
        try {
          const prevLevel = localProfile?.level ?? 1;
          const prevPetLevel = localProfile?.pet_level ?? 1;
          if (mode === "pomodoro") {
            await studentApi.completeStudySession({
              clientSessionKey: `pomo-${newSession.id}`,
              subject: selectedSubject,
              sessionType: "pomodoro",
              durationSeconds: Math.round(DURATIONS.pomodoro),
              notes: newSession.notes,
            });
          } else {
            await localDataProvider.feedDemoPet(5);
          }
          const activeDemo = await localDataProvider.getActiveProfile();
          await refreshDemoProfile();
          setXp(activeDemo.xp);
          setStreak(activeDemo.currentStreak);
          if (localProfile) {
            const nextProfile: Profile = {
              ...localProfile,
              xp: activeDemo.xp,
              level: activeDemo.level,
              current_streak: activeDemo.currentStreak,
              pet_xp: activeDemo.petXp,
              pet_level: activeDemo.petLevel,
            };
            setLocalProfile(nextProfile);
            onProfileUpdate?.(nextProfile);
          }
          if (activeDemo.level > prevLevel || activeDemo.petLevel > prevPetLevel) {
            confetti({
              particleCount: 160,
              spread: 90,
              origin: { y: 0.5 },
              colors: ["#087D60", "#17A17D", "#DFC99B", "#244B3B"],
            });
          }
        } catch (err) {
          setSyncError(
            err instanceof Error
              ? err.message
              : "Không thể đồng bộ phiên Pomodoro vào DemoDB."
          );
        }
      })();
      return;
    }

    if (authStatus === "AUTHENTICATED" && effectiveProfile) {
      dbService
        .recordProfileActivity(
          mode === "pomodoro" ? "pomodoro_focus" : "pomodoro_break",
          { activityKey: `pomodoro-${sessionId}` }
        )
        .then((result) => {
          if (result.updatedProfile) {
            setXp(result.updatedProfile.xp);
            setLocalProfile(result.updatedProfile);
            updateProfileLocally(result.updatedProfile);
            if (onProfileUpdate) {
              onProfileUpdate(result.updatedProfile);
            }
          }

          if (result.levelUp || result.petLevelUp) {
            confetti({
              particleCount: 160,
              spread: 90,
              origin: { y: 0.5 },
              colors: ["#087D60", "#17A17D", "#DFC99B", "#244B3B"],
            });
          }
        })
        .catch((err) => {
          const msg =
            err instanceof Error
              ? err.message
              : "Không thể cập nhật XP lên hồ sơ Supabase.";
          setSyncError(msg);
        });
    }

    if (mode === "pomodoro" && authStatus === "AUTHENTICATED" && !isDemoMode && supabaseConfigured) {
      studentApi
        .completeStudySession({
          clientSessionKey: `pomo-${newSession.id}`,
          subject: selectedSubject,
          sessionType: "pomodoro",
          durationSeconds: Math.round(DURATIONS.pomodoro),
          notes: newSession.notes,
        })
        .catch((err) => {
          if ((err as any)?.name === "AbortError") return;
          setSyncError(
            err instanceof Error
              ? err.message
              : "Không thể đồng bộ phiên Pomodoro lên máy chủ."
          );
        });
    }
  };

  const currentLevel = Math.floor(xp / 100) + 1;
  const currentLevelXp = xp % 100;

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const getThemeColors = () => {
    switch (mode) {
      case "pomodoro":
        return {
          primary: "text-[#087D60] dark:text-[#55C7A6]",
          bg: "bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60]",
          stroke: "stroke-[#087D60] dark:stroke-[#17A17D]",
          badge: "bg-[#E4EEE9] text-[#244B3B] border-[#087D60]/20 dark:bg-[#23382E] dark:text-[#BCE2D1]",
        };
      case "short_break":
        return {
          primary: "text-[#244B3B] dark:text-[#7FD1B9]",
          bg: "bg-[#244B3B] hover:bg-[#1a382c] dark:bg-[#23382E] dark:hover:bg-[#2d4a3c]",
          stroke: "stroke-[#244B3B] dark:stroke-[#55C7A6]",
          badge: "bg-[#E4EEE9] text-[#244B3B] border-[#244B3B]/20 dark:bg-[#23382E] dark:text-[#BCE2D1]",
        };
      case "long_break":
        return {
          primary: "text-[#7A5418] dark:text-[#E9C98E]",
          bg: "bg-[#9A6B21] hover:bg-[#7A5418] dark:bg-[#B47B2B] dark:hover:bg-[#9A6B21]",
          stroke: "stroke-[#B47B2B] dark:stroke-[#E9C98E]",
          badge: "bg-[#F6EEDF] text-[#7A5418] border-[#DFC99B] dark:bg-[#332A1C] dark:text-[#E9C98E]",
        };
    }
  };

  const colors = getThemeColors();

  const handleClearSessionLogs = () => {
    setSessionsToday([]);
    saveStatsToStorage([]);
    setConfirmClearLogs(false);
  };

  return (
    <div className="min-h-full bg-[#F5F3E8] dark:bg-[#141A16] text-[#30342F] dark:text-[#F1EFE6] flex flex-col font-sans transition-colors duration-200">
      {/* HEADER BAR */}
      <header className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#18201B] px-6 py-4 flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/15 dark:border-[#17A17D]/25 flex items-center justify-center text-[#087D60] dark:text-[#55C7A6]">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6]">
              StudyHub · Focus Studio
            </p>
            <h1 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tracking-tight">
              Đồng hồ Pomodoro & Âm thanh Tập trung
            </h1>
          </div>
        </div>

        {/* Dynamic XP Progress Tracker */}
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F6EEDF] dark:bg-[#332A1C] border border-[#DFC99B] dark:border-[#534227] text-[#7A5418] dark:text-[#E9C98E]">
            <Flame className="w-4 h-4 fill-current" />
            <span className="text-xs font-mono tabular-nums font-semibold">{streak} ngày</span>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
              <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Cấp {currentLevel}
              </span>
              <span className="text-xs text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                ({xp} XP)
              </span>
            </div>
            <div className="w-36 h-1.5 bg-[#E4EEE9] dark:bg-[#23382E] rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-[#087D60] dark:bg-[#17A17D] rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${currentLevelXp}%` }}
                transition={{ duration: 0.4 }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* CORE CONTENT LAYOUT */}
      {(isAuthBlockedStatus(authStatus) &&
        (supabaseConfigured || authMode === "misconfigured") &&
        !isDemoMode) ||
      syncError ? (
        <div className="max-w-6xl w-full mx-auto px-4 md:px-8 pt-6 space-y-3">
          {isAuthBlockedStatus(authStatus) &&
            (supabaseConfigured || authMode === "misconfigured") &&
            !isDemoMode && (
              <AuthStateNotice
                compact
                onOpenAuth={onOpenAuth}
                title="Đồng bộ XP, PomoPet và phiên học Pomodoro"
                unauthenticatedMessage="Bạn vẫn có thể bấm giờ và nghe âm thanh nền ngay trên trình duyệt. Hãy đăng nhập tài khoản Supabase để lưu XP, chuỗi ngày học và đồng bộ phiên học lên máy chủ."
              />
            )}
          {syncError && (
            <div className="rounded-xl border border-[#E8C5C0] bg-[#F9E8E6] px-4 py-2.5 text-xs text-[#9E382E] flex items-center justify-between gap-2">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Đóng
              </button>
            </div>
          )}
        </div>
      ) : null}

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 space-y-5">
          <EditorialCard padding="lg" className="flex flex-col items-center justify-center relative">
            {/* Mode Selector Tabs */}
            <div className="flex p-1 bg-[#F3F1E6] dark:bg-[#18201B] rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] mb-8 w-full max-w-md">
              <button
                onClick={() => setMode("pomodoro")}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  mode === "pomodoro"
                    ? "bg-[#087D60] text-white dark:bg-[#17A17D]"
                    : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Tập trung
              </button>
              <button
                onClick={() => setMode("short_break")}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  mode === "short_break"
                    ? "bg-[#244B3B] text-white dark:bg-[#23382E] dark:text-[#D5EBE1]"
                    : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                Nghỉ ngắn
              </button>
              <button
                onClick={() => setMode("long_break")}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  mode === "long_break"
                    ? "bg-[#9A6B21] text-white dark:bg-[#B47B2B]"
                    : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                Nghỉ dài
              </button>
            </div>

            {/* Circular Editorial Clock */}
            <div className="relative w-60 h-60 md:w-72 md:h-72 flex items-center justify-center mb-8">
              <svg className="absolute w-full h-full transform -rotate-90">
                <circle
                  cx="50%"
                  cy="50%"
                  r="45%"
                  className="stroke-[#E4EEE9] dark:stroke-[#23382E] fill-none transition-colors"
                  strokeWidth="6"
                />
                <motion.circle
                  cx="50%"
                  cy="50%"
                  r="45%"
                  className={`fill-none ${colors.stroke}`}
                  strokeWidth="7"
                  strokeLinecap="round"
                  initial={{ strokeDasharray: "283 283", strokeDashoffset: 0 }}
                  animate={{
                    strokeDashoffset: (283 * (1 - timeLeft / DURATIONS[mode])).toString(),
                  }}
                  transition={{ ease: "linear", duration: 0.5 }}
                  strokeDasharray="283"
                />
              </svg>

              <div className="flex flex-col items-center justify-center z-10">
                <span className="text-5xl md:text-6xl font-mono font-semibold tracking-tight tabular-nums select-none text-[#30342F] dark:text-[#F1EFE6]">
                  {formatTime(timeLeft)}
                </span>
                <span className={`text-[11px] uppercase font-semibold tracking-[0.14em] mt-2.5 ${colors.primary}`}>
                  {isActive ? "Đang tập trung" : "Sẵn sàng"}
                </span>
              </div>
            </div>

            {/* Clock Controls */}
            <div className="flex items-center gap-3.5 mb-7 z-10">
              <button
                onClick={resetTimer}
                className="p-3 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6] transition-colors cursor-pointer"
                title="Đặt lại đồng hồ"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={toggleTimer}
                className={`py-3.5 px-8 rounded-xl font-medium tracking-wide transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#E4EEE9] text-[#244B3B] border border-[#087D60]/20 hover:bg-[#d5e6dd] dark:bg-[#23382E] dark:text-[#D5EBE1] dark:hover:bg-[#2b4539]"
                    : `${colors.bg} text-white`
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isActive ? "Tạm dừng" : "Bắt đầu học"}
                </div>
              </button>

              <button
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playChime(true);
                }}
                className={`p-3 rounded-xl border transition-colors cursor-pointer ${
                  soundEnabled
                    ? "bg-[#E4EEE9] text-[#087D60] border-[#087D60]/20 dark:bg-[#23382E] dark:text-[#55C7A6] dark:border-[#17A17D]/30"
                    : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#858579] border-[#E7E5DB] dark:border-[#2B3730]"
                }`}
                title={soundEnabled ? "Tắt âm báo kết thúc" : "Bật âm báo kết thúc"}
              >
                {soundEnabled ? <Bell className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            {mode === "pomodoro" && (
              <div className="w-full max-w-md bg-[#F3F1E6] dark:bg-[#18201B] p-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] uppercase tracking-[0.1em] mb-1.5">
                    Môn học tập trung (6 môn GDPT 2018)
                  </label>
                  <select
                    aria-label="Môn học Pomodoro"
                    value={selectedSubject}
                    onChange={(e) => setSelectedSubject(e.target.value)}
                    className="w-full text-sm bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] focus:border-[#087D60] rounded-lg py-2 px-3 text-[#30342F] dark:text-[#F1EFE6] outline-none"
                  >
                    {POMODORO_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] uppercase tracking-[0.1em] mb-1.5">
                    Mục tiêu phiên học này
                  </label>
                  <input
                    type="text"
                    placeholder={`Ví dụ: Ôn tập trọng tâm ${selectedSubject}...`}
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    className="w-full text-sm bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] focus:border-[#087D60] dark:focus:border-[#17A17D] rounded-lg py-2 px-3 text-[#30342F] dark:text-[#F1EFE6] outline-none transition-colors placeholder:text-[#858579]/70"
                  />
                </div>
              </div>
            )}
          </EditorialCard>

          {/* KEYBOARD SHORTCUTS */}
          <EditorialCard padding="sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg text-[#087D60] dark:text-[#55C7A6]">
                  <Keyboard className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Phím tắt điều khiển nhanh
                  </p>
                  <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                    Thao tác nhanh khi đang ghi chép
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowShortcuts(!showShortcuts)}
                className="text-xs px-3 py-1.5 rounded-lg bg-[#F3F1E6] dark:bg-[#18201B] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] transition-colors cursor-pointer"
              >
                {showShortcuts ? "Ẩn phím tắt" : "Xem phím tắt"}
              </button>
            </div>

            <AnimatePresence>
              {showShortcuts && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="pt-4 mt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { label: "Bắt đầu / Tạm dừng", key: "Space" },
                      { label: "Đặt lại đồng hồ", key: "Esc" },
                      { label: "Chế độ Tập trung (25p)", key: "P" },
                      { label: "Nghỉ ngắn (5p)", key: "S" },
                      { label: "Nghỉ dài (15p)", key: "L" },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex justify-between items-center px-3 py-2 rounded-lg bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730]"
                      >
                        <span className="text-[#858579] dark:text-[#9BA59B]">{item.label}</span>
                        <kbd className="px-2 py-0.5 rounded bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[#244B3B] dark:text-[#D5EBE1] font-mono font-semibold">
                          {item.key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </EditorialCard>
        </div>

        {/* RIGHT COLUMN */}
        <div className="lg:col-span-5 space-y-5">
          {localProfile && (
            <PomoPetWidget
              profile={localProfile}
              onProfileUpdate={(updated) => {
                setLocalProfile(updated);
                setXp(updated.xp ?? 0);
                setStreak(updated.current_streak ?? 0);
                updateProfileLocally(updated);
                if (onProfileUpdate) onProfileUpdate(updated);
              }}
            />
          )}

          {/* Ambient Sound Center Card */}
          <EditorialCard>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
                <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  Âm thanh Nền Tập trung
                </h2>
              </div>
              <EditorialBadge tone="sage">Web Audio</EditorialBadge>
            </div>

            <p className="text-xs text-[#858579] dark:text-[#9BA59B] mb-4 leading-relaxed">
              Tạo tiếng ồn trắng, tiếng mưa hoặc âm nền êm dịu trực tiếp trên trình duyệt để giảm nhiễu xung quanh.
            </p>

            <div className="grid grid-cols-2 gap-2.5 mb-4">
              {[
                { id: "none", label: "Tắt nhạc nền", desc: "Không phát âm" },
                { id: "white", label: "White Noise", desc: "Tiếng ồn trắng" },
                { id: "brown", label: "Brown Noise", desc: "Tiếng ồn trầm" },
                { id: "rain", label: "Cozy Rain", desc: "Mưa rơi nhẹ" },
                { id: "meditation", label: "Focus Drone", desc: "Âm thiền êm" },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleAmbientSoundChange(item.id as any)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    ambientSound === item.id
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 dark:border-[#17A17D]/50 text-[#244B3B] dark:text-[#D5EBE1]"
                      : "bg-[#F3F1E6] dark:bg-[#18201B] hover:bg-[#ECE9DC] dark:hover:bg-[#23382E]/50 border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                  }`}
                >
                  <p className="text-xs font-semibold leading-tight">{item.label}</p>
                  <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>

            {ambientSound !== "none" && (
              <div className="p-3.5 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730]">
                <div className="flex justify-between items-center text-xs mb-2">
                  <div className="flex items-center gap-1.5 text-[#858579] dark:text-[#9BA59B]">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Âm lượng</span>
                  </div>
                  <span className="font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6] font-semibold">
                    {Math.round(ambientVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={ambientVolume}
                  onChange={(e) => setAmbientVolume(parseFloat(e.target.value))}
                  className="w-full accent-[#087D60] dark:accent-[#17A17D] h-1.5 bg-[#E7E5DB] dark:bg-[#2B3730] rounded-lg appearance-none cursor-pointer"
                />
              </div>
            )}
          </EditorialCard>

          {/* Session Log / History Card */}
          <EditorialCard className="flex flex-col max-h-[380px]">
            <div className="flex justify-between items-center mb-3 gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
                <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  Nhật ký Học tập Hôm nay
                </h2>
              </div>
              {sessionsToday.length > 0 && !confirmClearLogs && (
                <button
                  onClick={() => setConfirmClearLogs(true)}
                  className="text-[11px] text-[#858579] hover:text-[#9E382E] dark:hover:text-[#F0ABA4] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Xóa hết
                </button>
              )}
            </div>

            {confirmClearLogs && (
              <div className="mb-3 p-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] flex items-center justify-between gap-2 text-xs text-[#9E382E] dark:text-[#F0ABA4]">
                <span>Xóa toàn bộ nhật ký hôm nay?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleClearSessionLogs}
                    className="px-2 py-1 rounded-lg bg-[#9E382E] text-white font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" /> Xóa
                  </button>
                  <button
                    onClick={() => setConfirmClearLogs(false)}
                    className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    aria-label="Hủy"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 custom-scrollbar">
              <AnimatePresence initial={false}>
                {sessionsToday.length === 0 ? (
                  <div className="py-10 text-center flex flex-col items-center justify-center gap-2">
                    <Clock className="w-7 h-7 text-[#858579]/50 stroke-[1.5]" />
                    <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed max-w-[220px]">
                      Chưa hoàn thành phiên học nào hôm nay. Hãy bắt đầu phiên đầu tiên của bạn.
                    </p>
                  </div>
                ) : (
                  sessionsToday.map((session) => (
                    <motion.div
                      key={session.id}
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="p-3 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] flex justify-between items-center gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <EditorialBadge
                            tone={
                              session.mode === "pomodoro"
                                ? "sage"
                                : session.mode === "long_break"
                                ? "amber"
                                : "neutral"
                            }
                          >
                            {session.mode === "pomodoro" ? "Tập trung" : "Nghỉ ngơi"}
                          </EditorialBadge>
                          <span className="text-[11px] text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                            {session.completedAt}
                          </span>
                        </div>
                        <p className="text-xs text-[#30342F] dark:text-[#F1EFE6] font-medium truncate max-w-[220px]">
                          {session.notes}
                        </p>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                        <span className="text-xs font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6] font-semibold">
                          +{session.xpGained} XP
                        </span>
                        <span className="text-[10px] text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                          {session.durationMinutes} phút
                        </span>
                      </div>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </EditorialCard>
        </div>
      </main>
    </div>
  );
}
