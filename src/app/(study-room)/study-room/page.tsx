import React, { useState, useEffect, useRef } from "react";
import {
  Users,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Send,
  Plus,
  DoorOpen,
  Share2,
  Clock,
  MessageSquare,
  Tv,
  Play,
  Pause,
  RotateCcw,
  CheckCircle,
  Lock,
  Compass,
  Code,
  Radio,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { io } from "socket.io-client";
import LofiPlayer from "../../../components/LofiPlayer";
import { getValidAccessTokenOutcome } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EditorialBadge } from "../../../components/ui/EditorialPrimitives";

interface Participant {
  id: string;
  name: string;
  avatar: string;
  isMuted: boolean;
  isCameraOff: boolean;
  isSpeaking: boolean;
  isMe?: boolean;
}

interface Room {
  id: string;
  name: string;
  topic: string;
  isLocked: boolean;
  participantsCount: number;
  maxParticipants: number;
  creatorId: string;
  isActivePomodoro: boolean;
  pomodoroTimeLeft: number;
}

interface ChatMessage {
  id: string;
  senderName: string;
  senderId: string;
  content: string;
  timestamp: Date;
  isSystem?: boolean;
}

interface StudyRoomPageProps {
  onOpenAuth?: () => void;
}

export default function StudyRoomPage({ onOpenAuth }: StudyRoomPageProps = {}) {
  const {
    status: authStatus,
    mode: authMode,
    profile: authProfile,
    isDemoMode,
    supabaseConfigured,
    sessionEpoch,
  } = useAuth();
  const requiresSupabaseAuth = supabaseConfigured || authMode === "misconfigured";
  const isBlockedByAuth = requiresSupabaseAuth
    ? isAuthBlockedStatus(authStatus) || isDemoMode
    : authStatus === "INITIALIZING" ||
      authStatus === "CONFIGURATION_ERROR" ||
      authStatus === "PROFILE_LOADING" ||
      authStatus === "PROFILE_ERROR";
  const myDisplayName = authProfile?.full_name || "Bạn (Tôi)";

  const [rooms, setRooms] = useState<Room[]>([
    {
      id: "room-1",
      name: "Ôn tập Vật lý 10 — Động lực học",
      topic: "Vật lý THPT",
      isLocked: false,
      participantsCount: 3,
      maxParticipants: 8,
      creatorId: "user-2",
      isActivePomodoro: true,
      pomodoroTimeLeft: 1420,
    },
    {
      id: "room-2",
      name: "Cùng Học Toán & Luyện đề",
      topic: "Toán học",
      isLocked: false,
      participantsCount: 4,
      maxParticipants: 10,
      creatorId: "user-3",
      isActivePomodoro: false,
      pomodoroTimeLeft: 1500,
    },
    {
      id: "room-3",
      name: "IELTS Speaking & Writing",
      topic: "Ngoại Ngữ",
      isLocked: true,
      participantsCount: 2,
      maxParticipants: 4,
      creatorId: "user-4",
      isActivePomodoro: true,
      pomodoroTimeLeft: 600,
    },
  ]);

  const [activeRoom, setActiveRoom] = useState<Room | null>(null);

  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newRoomName, setNewRoomName] = useState<string>("");
  const [newRoomTopic, setNewRoomTopic] = useState<string>("Học tự do");
  const [newRoomLocked, setNewRoomLocked] = useState<boolean>(false);
  const [newRoomMaxUsers, setNewRoomMaxUsers] = useState<number>(6);

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [messageInput, setMessageInput] = useState<string>("");

  const [isMyMicMuted, setIsMyMicMuted] = useState<boolean>(false);
  const [isMyCameraOff, setIsMyCameraOff] = useState<boolean>(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);

  const [pomoMinutes, setPomoMinutes] = useState<number>(25);
  const [pomoSeconds, setPomoSeconds] = useState<number>(0);
  const [isPomoRunning, setIsPomoRunning] = useState<boolean>(false);
  const [isPomoWorkSession, setIsPomoWorkSession] = useState<boolean>(true);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [showDeveloperGuide, setShowDeveloperGuide] = useState<boolean>(false);

  const socketRef = useRef<any>(null);
  const [_socketConnected, setSocketConnected] = useState<boolean>(false);

  useEffect(() => {
    if (!roomNotice) return;
    const t = setTimeout(() => setRoomNotice(null), 4000);
    return () => clearTimeout(t);
  }, [roomNotice]);

  // Reset active room cleanly whenever the auth session epoch changes or auth becomes blocked
  useEffect(() => {
    setActiveRoom(null);
    setParticipants([]);
    setChatMessages([]);
    setIsPomoRunning(false);
    setIsScreenSharing(false);
    setIsMyCameraOff(true);
    setSocketConnected(false);
  }, [sessionEpoch, isBlockedByAuth]);

  useEffect(() => {
    if (!activeRoom || isBlockedByAuth) return;

    let cancelled = false;
    let activeSocket: any = null;

    (async () => {
      let token: string | undefined;
      if (supabaseConfigured && !isDemoMode) {
        const outcome = await getValidAccessTokenOutcome();
        if (cancelled) return;
        if (outcome.status !== "ok") {
          setSocketConnected(false);
          setRoomNotice(
            outcome.status === "network_error"
              ? "Không thể xác minh phiên đăng nhập do lỗi mạng. Vui lòng thử lại."
              : "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại."
          );
          return;
        }
        token = outcome.token;
      }

      const socket = io({
        auth: token ? { token } : undefined,
      });
      activeSocket = socket;
      socketRef.current = socket;

      socket.on("connect", () => {
        setSocketConnected(true);
      });

      socket.on("connect_error", (err: Error) => {
        setSocketConnected(false);
        setRoomNotice(
          err?.message
            ? `Lỗi kết nối phòng học: ${err.message}`
            : "Không thể kết nối máy chủ phòng học trực tuyến."
        );
      });

      socket.on("disconnect", () => {
        setSocketConnected(false);
      });

      socket.emit("join-room", activeRoom.id);
    })();

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.disconnect();
      }
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [activeRoom?.id, authStatus, isBlockedByAuth, isDemoMode, supabaseConfigured, sessionEpoch]);

  useEffect(() => {
    async function getMedia() {
      if (!isMyCameraOff) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 320, height: 240 },
            audio: true,
          });
          setLocalStream(stream);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
        } catch (err) {
          console.error("Không thể truy cập camera/micro: ", err);
          setIsMyCameraOff(true);
        }
      } else {
        if (localStream) {
          localStream.getTracks().forEach((track) => track.stop());
          setLocalStream(null);
        }
      }
    }
    getMedia();

    return () => {
      if (localStream) {
        localStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isMyCameraOff]);

  const joinRoom = (room: Room) => {
    if (isBlockedByAuth) {
      setRoomNotice("Vui lòng đăng nhập tài khoản Supabase trước khi tham gia phòng học.");
      return;
    }
    setActiveRoom(room);

    const initialParticipants: Participant[] = [
      {
        id: "me",
        name: myDisplayName,
        avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=me",
        isMuted: isMyMicMuted,
        isCameraOff: isMyCameraOff,
        isSpeaking: false,
        isMe: true,
      },
      {
        id: "user-2",
        name: "Minh Thư (Trưởng nhóm)",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=Thu",
        isMuted: false,
        isCameraOff: false,
        isSpeaking: false,
      },
      {
        id: "user-3",
        name: "Quốc Anh",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=Anh",
        isMuted: true,
        isCameraOff: false,
        isSpeaking: false,
      },
    ];

    if (room.participantsCount >= 4) {
      initialParticipants.push({
        id: "user-4",
        name: "Thảo Vy",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=Vy",
        isMuted: false,
        isCameraOff: true,
        isSpeaking: false,
      });
    }

    setParticipants(initialParticipants);

    setChatMessages([
      {
        id: "sys-1",
        senderName: "Hệ thống",
        senderId: "system",
        content: `Bạn đã tham gia vào phòng: "${room.name}"`,
        timestamp: new Date(),
        isSystem: true,
      },
      {
        id: "msg-1",
        senderName: "Minh Thư (Trưởng nhóm)",
        senderId: "user-2",
        content: "Chào bạn nhé! Cùng tập trung học thôi nào. Mình chuẩn bị bật Pomodoro 25 phút nha.",
        timestamp: new Date(Date.now() - 3 * 60000),
      },
    ]);

    const totalSecs = room.pomodoroTimeLeft;
    setPomoMinutes(Math.floor(totalSecs / 60));
    setPomoSeconds(totalSecs % 60);
    setIsPomoRunning(room.isActivePomodoro);
  };

  const leaveRoom = () => {
    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      setLocalStream(null);
    }
    setIsMyCameraOff(true);
    setIsScreenSharing(false);
    setActiveRoom(null);
  };

  useEffect(() => {
    if (activeRoom) {
      setParticipants((prev) =>
        prev.map((p) =>
          p.isMe ? { ...p, isMuted: isMyMicMuted, isCameraOff: isMyCameraOff } : p
        )
      );
    }
  }, [isMyMicMuted, isMyCameraOff]);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isPomoRunning && activeRoom) {
      interval = setInterval(() => {
        if (pomoSeconds > 0) {
          setPomoSeconds((prev) => prev - 1);
        } else if (pomoMinutes > 0) {
          setPomoMinutes((prev) => prev - 1);
          setPomoSeconds(59);
        } else {
          setIsPomoRunning(false);
          const nextSession = !isPomoWorkSession;
          setIsPomoWorkSession(nextSession);
          setPomoMinutes(nextSession ? 25 : 5);
          setPomoSeconds(0);

          setChatMessages((prev) => [
            ...prev,
            {
              id: `sys-alert-${Date.now()}`,
              senderName: "Hệ thống",
              senderId: "system",
              content: nextSession
                ? "Hết giờ giải lao! Bắt đầu phiên làm việc Pomodoro mới (25 phút)."
                : "Đã hoàn thành 1 phiên Pomodoro học tập! Hãy nghỉ ngơi 5 phút.",
              timestamp: new Date(),
              isSystem: true,
            },
          ]);
        }
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPomoRunning, pomoMinutes, pomoSeconds, isPomoWorkSession, activeRoom]);

  useEffect(() => {
    if (!activeRoom) return;

    const interval = setInterval(() => {
      setParticipants((prev) => {
        const randIdx = Math.floor(Math.random() * prev.length);
        return prev.map((p, idx) => {
          if (p.isMe) return p;
          if (idx === randIdx && !p.isMuted) {
            return { ...p, isSpeaking: true };
          }
          return { ...p, isSpeaking: false };
        });
      });

      setTimeout(() => {
        setParticipants((prev) => prev.map((p) => ({ ...p, isSpeaking: false })));
      }, 2500);

      const randomChats = [
        "Mọi người đang ôn đến phần nào rồi thế?",
        "Bài này áp dụng định luật bảo toàn hay định luật II Newton nhỉ?",
        "Trợ lý AI giải thích từng bước rõ lắm, mọi người thử xem.",
        "Phiên học này tập trung hiệu quả thật.",
        "Pomodoro còn mấy phút nữa nhỉ mọi người?",
      ];

      if (Math.random() > 0.75) {
        const otherPeers = participants.filter((p) => !p.isMe);
        if (otherPeers.length > 0) {
          const sender = otherPeers[Math.floor(Math.random() * otherPeers.length)];
          const content = randomChats[Math.floor(Math.random() * randomChats.length)];

          setChatMessages((prev) => [
            ...prev,
            {
              id: `sim-msg-${Date.now()}`,
              senderName: sender.name,
              senderId: sender.id,
              content: content,
              timestamp: new Date(),
            },
          ]);
        }
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [activeRoom, participants]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim()) return;

    const newMsg: ChatMessage = {
      id: `chat-${Date.now()}`,
      senderName: myDisplayName,
      senderId: "me",
      content: messageInput.trim(),
      timestamp: new Date(),
    };

    setChatMessages((prev) => [...prev, newMsg]);
    setMessageInput("");

    const userText = messageInput.toLowerCase();
    if (userText.includes("ai") || userText.includes("giải") || userText.includes("hỏi")) {
      setTimeout(() => {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `reply-${Date.now()}`,
            senderName: "Minh Thư (Trưởng nhóm)",
            senderId: "user-2",
            content:
              "Nếu cần giải bài chi tiết thì mở tab Trợ lý Học tập AI ở thanh bên nhé, quét ảnh đề bài rất nhanh!",
            timestamp: new Date(),
          },
        ]);
      }, 1500);
    }
  };

  const handleCreateRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;

    const newRoom: Room = {
      id: `room-${Date.now()}`,
      name: newRoomName.trim(),
      topic: newRoomTopic,
      isLocked: newRoomLocked,
      participantsCount: 1,
      maxParticipants: newRoomMaxUsers,
      creatorId: "me",
      isActivePomodoro: false,
      pomodoroTimeLeft: 1500,
    };

    setRooms((prev) => [newRoom, ...prev]);
    setNewRoomName("");
    setShowCreateModal(false);
    joinRoom(newRoom);
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden text-[#30342F] dark:text-[#F1EFE6] transition-colors duration-200">
      {/* 1. ROOMS DIRECTORY SIDEBAR */}
      <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-[#E7E5DB] dark:border-[#2B3730] flex flex-col shrink-0 bg-[#F3F1E6] dark:bg-[#18201B]">
        <div className="p-4 md:p-5 border-b border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#087D60] dark:text-[#55C7A6]" />
              <h2 className="font-serif text-base font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6]">
                Phòng Học Nhóm
              </h2>
            </div>

            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tạo phòng
            </button>
          </div>

          <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed">
            Học nhóm thời gian thực, đồng bộ đồng hồ Pomodoro và nghe nhạc nền chung.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
          <h3 className="text-[11px] uppercase font-semibold tracking-[0.12em] text-[#858579] dark:text-[#9BA59B] px-1 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" /> Phòng đang mở ({rooms.length})
          </h3>

          <div className="space-y-2.5">
            {rooms.map((room) => {
              const isSelected = activeRoom?.id === room.id;
              return (
                <div
                  key={room.id}
                  onClick={() => joinRoom(room)}
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer text-left group ${
                    isSelected
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 dark:border-[#17A17D]/50"
                      : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4
                      className={`text-xs font-semibold line-clamp-1 ${
                        isSelected
                          ? "text-[#244B3B] dark:text-[#D5EBE1]"
                          : "text-[#30342F] dark:text-[#F1EFE6]"
                      }`}
                    >
                      {room.name}
                    </h4>
                    {room.isLocked && <Lock className="w-3 h-3 text-[#858579] shrink-0 mt-0.5" />}
                  </div>

                  <div className="flex items-center justify-between mt-2.5 text-[11px] text-[#858579] dark:text-[#9BA59B]">
                    <span className="px-2 py-0.5 rounded-md bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[10px] font-medium text-[#30342F] dark:text-[#F1EFE6]">
                      {room.topic}
                    </span>
                    <span className="flex items-center gap-1 font-mono tabular-nums">
                      <Users className="w-3 h-3" />
                      {room.participantsCount}/{room.maxParticipants}
                    </span>
                  </div>

                  {room.isActivePomodoro && (
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[#087D60] dark:text-[#55C7A6] font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#087D60] dark:bg-[#55C7A6]" />
                      <span>Pomodoro đang chạy</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-[#E7E5DB] dark:border-[#2B3730]">
          <button
            onClick={() => setShowDeveloperGuide(true)}
            className="w-full flex items-center justify-center gap-2 py-2 border border-dashed border-[#E7E5DB] dark:border-[#2B3730] rounded-xl hover:border-[#087D60]/40 hover:bg-[#E4EEE9]/50 dark:hover:bg-[#23382E]/50 text-xs text-[#087D60] dark:text-[#55C7A6] transition-colors font-medium cursor-pointer"
          >
            <Code className="w-3.5 h-3.5" />
            Kiến trúc đồng bộ WebRTC
          </button>
        </div>
      </aside>

      {/* 2. CORE STAGE */}
      <section className="flex-1 flex flex-col h-full min-w-0 overflow-hidden relative">
        {isBlockedByAuth ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-xl w-full">
              <AuthStateNotice
                onOpenAuth={onOpenAuth}
                requireSupabaseInDemo={requiresSupabaseAuth}
                title="Đăng nhập để tham gia Phòng học nhóm"
                unauthenticatedMessage="Phòng học nhóm trực tuyến yêu cầu xác thực tài khoản Supabase để kết nối đồng bộ Pomodoro và thảo luận phòng học."
              />
            </div>
          </div>
        ) : (
        <AnimatePresence mode="wait">
          {!activeRoom ? (
            <motion.div
              key="empty-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col items-center justify-center p-8 text-center"
            >
              <div className="p-5 rounded-2xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/20 text-[#087D60] dark:text-[#55C7A6] mb-4">
                <Users className="w-9 h-9" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Chọn một phòng để bắt đầu học nhóm
              </h3>
              <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] max-w-md mt-1.5 leading-relaxed">
                Nhấp vào phòng học ở danh sách bên trái hoặc tự tạo phòng mới để cùng bạn bè tập trung theo Pomodoro.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="active-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col lg:flex-row overflow-hidden"
            >
              {/* PRIMARY DISPLAY */}
              <div className="flex-1 flex flex-col overflow-y-auto p-4 md:p-6 space-y-4">
                {roomNotice && (
                  <div className="px-4 py-2.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center justify-between gap-2">
                    <span>{roomNotice}</span>
                    <button
                      onClick={() => setRoomNotice(null)}
                      className="p-1 rounded hover:bg-black/5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-3.5 border-b border-[#E7E5DB] dark:border-[#2B3730]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                        {activeRoom.name}
                      </h2>
                      <EditorialBadge tone="sage">{activeRoom.topic}</EditorialBadge>
                    </div>
                    <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-0.5">
                      Phòng học nhóm trực tuyến
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        const code = `STUDY-${activeRoom.id.toUpperCase()}`;
                        navigator.clipboard?.writeText(code).catch(() => {});
                        setRoomNotice(`Mã mời phòng học: ${code} (đã sao chép)`);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] rounded-xl text-xs font-medium hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] transition-colors cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Mời học
                    </button>
                    <button
                      onClick={leaveRoom}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[#F9E8E6] hover:bg-[#f2d6d2] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-[#9E382E] dark:text-[#F0ABA4] rounded-xl text-xs font-medium transition-colors cursor-pointer"
                    >
                      <DoorOpen className="w-3.5 h-3.5" />
                      Rời phòng
                    </button>
                  </div>
                </header>

                {/* SHARED POMODORO */}
                <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col md:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                        Pomodoro chung của phòng
                      </h3>
                      <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
                        {isPomoWorkSession ? "Đang trong phiên tập trung" : "Đang giải lao ngắn"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-2xl md:text-3xl font-mono tabular-nums font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6] bg-[#F3F1E6] dark:bg-[#18201B] px-4 py-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730]">
                      {String(pomoMinutes).padStart(2, "0")}:{String(pomoSeconds).padStart(2, "0")}
                    </div>

                    <div className="flex items-center gap-1.5 bg-[#F3F1E6] dark:bg-[#18201B] p-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730]">
                      <button
                        onClick={() => setIsPomoRunning(!isPomoRunning)}
                        className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          isPomoRunning
                            ? "bg-[#F6EEDF] text-[#7A5418] dark:bg-[#332A1C] dark:text-[#E9C98E]"
                            : "bg-[#E4EEE9] text-[#087D60] dark:bg-[#23382E] dark:text-[#55C7A6]"
                        }`}
                        title={isPomoRunning ? "Tạm dừng" : "Bắt đầu"}
                      >
                        {isPomoRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={() => {
                          setIsPomoRunning(false);
                          setPomoMinutes(25);
                          setPomoSeconds(0);
                        }}
                        className="p-1.5 rounded-lg text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] transition-colors cursor-pointer"
                        title="Đặt lại đồng hồ"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* PARTICIPANTS */}
                <div className="flex flex-row flex-wrap items-center justify-start gap-4 h-fit py-1">
                  {participants.map((p) => {
                    const isSpeaking = p.isSpeaking;
                    return (
                      <div
                        key={p.id}
                        className={`w-full min-w-[130px] max-w-[175px] h-fit flex flex-col items-center justify-center p-4 rounded-2xl border bg-[#FCFCF9] dark:bg-[#1E2721] transition-colors gap-3 ${
                          isSpeaking
                            ? "border-[#087D60] dark:border-[#17A17D]"
                            : "border-[#E7E5DB] dark:border-[#2B3730]"
                        }`}
                      >
                        <div className="relative shrink-0">
                          <img
                            src={p.avatar}
                            alt={p.name}
                            className={`w-14 h-14 rounded-full border-2 object-cover bg-[#F3F1E6] dark:bg-[#18201B] shrink-0 ${
                              isSpeaking
                                ? "border-[#087D60]"
                                : p.isMuted
                                ? "border-[#E7E5DB] dark:border-[#2B3730]"
                                : "border-[#244B3B] dark:border-[#55C7A6]"
                            }`}
                            referrerPolicy="no-referrer"
                          />
                        </div>

                        <div className="text-center w-full min-w-0">
                          <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] break-words leading-snug px-1">
                            {p.name}
                          </p>
                          {isSpeaking && (
                            <span className="text-[10px] font-medium text-[#087D60] dark:text-[#55C7A6] mt-0.5 block">
                              Đang phát biểu
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div
                            className={`p-1.5 rounded-lg border flex items-center justify-center ${
                              p.isMuted
                                ? "bg-[#F9E8E6] text-[#9E382E] border-[#E8C5C0] dark:bg-[#35201E] dark:text-[#F0ABA4] dark:border-[#59322F]"
                                : "bg-[#E4EEE9] text-[#087D60] border-[#087D60]/20 dark:bg-[#23382E] dark:text-[#55C7A6] dark:border-[#17A17D]/30"
                            }`}
                          >
                            {p.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          </div>

                          <div
                            className={`p-1.5 rounded-lg border flex items-center justify-center ${
                              p.isCameraOff
                                ? "bg-[#F9E8E6] text-[#9E382E] border-[#E8C5C0] dark:bg-[#35201E] dark:text-[#F0ABA4] dark:border-[#59322F]"
                                : "bg-[#E4EEE9] text-[#087D60] border-[#087D60]/20 dark:bg-[#23382E] dark:text-[#55C7A6] dark:border-[#17A17D]/30"
                            }`}
                          >
                            {p.isCameraOff ? (
                              <VideoOff className="w-3.5 h-3.5" />
                            ) : (
                              <Video className="w-3.5 h-3.5" />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* MEDIA CONTROLS BAR */}
                <div className="py-3 px-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsMyMicMuted(!isMyMicMuted)}
                      className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        isMyMicMuted
                          ? "bg-[#F9E8E6] text-[#9E382E] border-[#E8C5C0] dark:bg-[#35201E] dark:text-[#F0ABA4] dark:border-[#59322F]"
                          : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] border-[#E7E5DB] dark:border-[#2B3730]"
                      }`}
                      title={isMyMicMuted ? "Bật micro" : "Tắt micro"}
                    >
                      {isMyMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>

                    <button
                      onClick={() => setIsMyCameraOff(!isMyCameraOff)}
                      className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        isMyCameraOff
                          ? "bg-[#F9E8E6] text-[#9E382E] border-[#E8C5C0] dark:bg-[#35201E] dark:text-[#F0ABA4] dark:border-[#59322F]"
                          : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] border-[#E7E5DB] dark:border-[#2B3730]"
                      }`}
                      title={isMyCameraOff ? "Bật camera" : "Tắt camera"}
                    >
                      {isMyCameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    </button>

                    <button
                      onClick={() => {
                        const next = !isScreenSharing;
                        setIsScreenSharing(next);
                        setRoomNotice(
                          next
                            ? "Đã bật chế độ chia sẻ màn hình với phòng học."
                            : "Đã dừng chia sẻ màn hình."
                        );
                      }}
                      className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        isScreenSharing
                          ? "bg-[#087D60] text-white border-transparent dark:bg-[#17A17D]"
                          : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] border-[#E7E5DB] dark:border-[#2B3730]"
                      }`}
                      title="Chia sẻ màn hình"
                    >
                      <Tv className="w-4 h-4" />
                    </button>
                  </div>

                  <span className="text-[11px] text-[#858579] dark:text-[#9BA59B] hidden md:inline">
                    Kết nối phòng học đồng bộ
                  </span>
                </div>
              </div>

              {/* SECONDARY PANEL: LOFI + ROOM CHAT */}
              <div className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-[#E7E5DB] dark:border-[#2B3730] flex flex-col shrink-0 bg-[#FCFCF9] dark:bg-[#1E2721] h-full">
                <div className="p-4 border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F3F1E6] dark:bg-[#18201B]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#858579] dark:text-[#9BA59B] mb-2.5 flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
                    <span>Nhạc nền Phòng học</span>
                  </h4>
                  <LofiPlayer
                    roomId={activeRoom.id}
                    isHost={activeRoom.creatorId === "me"}
                    socket={socketRef.current}
                  />
                </div>

                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-4 border-b border-[#E7E5DB] dark:border-[#2B3730] shrink-0 flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
                      <span>Thảo luận phòng</span>
                    </h4>
                    <EditorialBadge tone="sage">{chatMessages.length} tin</EditorialBadge>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
                    {chatMessages.map((msg) => (
                      <div key={msg.id} className="text-xs">
                        {msg.isSystem ? (
                          <div className="text-center py-1.5 px-3 text-[11px] text-[#858579] dark:text-[#9BA59B] bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl max-w-[92%] mx-auto">
                            {msg.content}
                          </div>
                        ) : (
                          <div className={`space-y-1 max-w-[85%] ${msg.senderId === "me" ? "ml-auto" : ""}`}>
                            <div
                              className={`flex items-center gap-1.5 ${
                                msg.senderId === "me" ? "justify-end" : "justify-start"
                              }`}
                            >
                              <span
                                className={`font-semibold ${
                                  msg.senderId === "me"
                                    ? "text-[#087D60] dark:text-[#55C7A6]"
                                    : "text-[#7A5418] dark:text-[#E9C98E]"
                                }`}
                              >
                                {msg.senderName}
                              </span>
                              <span className="text-[10px] text-[#858579] font-mono tabular-nums">
                                {msg.timestamp.toLocaleTimeString("vi-VN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                            <p
                              className={`p-3 rounded-2xl border leading-relaxed whitespace-pre-wrap select-text text-xs ${
                                msg.senderId === "me"
                                  ? "bg-[#087D60] dark:bg-[#17A17D] text-white border-transparent rounded-tr-none"
                                  : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] border-[#E7E5DB] dark:border-[#2B3730] rounded-tl-none"
                              }`}
                            >
                              {msg.content}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={handleSendChat}
                    className="p-4 border-t border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] shrink-0"
                  >
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={messageInput}
                        onChange={(e) => setMessageInput(e.target.value)}
                        placeholder="Nhập tin nhắn trao đổi..."
                        className="w-full pl-3.5 pr-11 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!messageInput.trim()}
                        className={`absolute right-1.5 p-2 rounded-lg transition-colors ${
                          messageInput.trim()
                            ? "text-white bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] cursor-pointer"
                            : "text-[#858579] bg-transparent cursor-not-allowed"
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        )}
      </section>

      {/* 3. CREATE ROOM MODAL */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl overflow-hidden shadow-lg"
            >
              <header className="px-5 py-4 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between">
                <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Tạo phòng học nhóm mới
                </h3>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="text-xs text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer px-2 py-1 rounded"
                >
                  Đóng
                </button>
              </header>

              <form onSubmit={handleCreateRoomSubmit} className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                    Tên phòng học
                  </label>
                  <input
                    type="text"
                    required
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Ví dụ: Ôn thi Vật lý 10 Chương II"
                    className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                    Chủ đề học tập
                  </label>
                  <select
                    value={newRoomTopic}
                    onChange={(e) => setNewRoomTopic(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] cursor-pointer"
                  >
                    <option value="Toán học">Toán học</option>
                    <option value="Vật lý THPT">Vật lý THPT</option>
                    <option value="Hóa học">Hóa học</option>
                    <option value="Ngoại Ngữ">Ngoại Ngữ</option>
                    <option value="Học tự do">Học tự do</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                      Số lượng tối đa
                    </label>
                    <input
                      type="number"
                      min="2"
                      max="15"
                      value={newRoomMaxUsers}
                      onChange={(e) => setNewRoomMaxUsers(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] font-mono tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col justify-end pb-1.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newRoomLocked}
                        onChange={(e) => setNewRoomLocked(e.target.checked)}
                        className="rounded border-[#E7E5DB] text-[#087D60] focus:ring-0 cursor-pointer"
                      />
                      <span className="text-xs text-[#30342F] dark:text-[#F1EFE6] font-medium">
                        Phòng riêng tư
                      </span>
                    </label>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 hover:bg-[#F3F1E6] dark:hover:bg-[#23382E] rounded-xl text-xs font-medium text-[#858579] dark:text-[#9BA59B] cursor-pointer"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    Tạo & Vào phòng
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. DEVELOPER ARCHITECTURE DRAWER */}
      <AnimatePresence>
        {showDeveloperGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/45 backdrop-blur-xs p-4">
            <motion.div
              initial={{ x: 300, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 300, opacity: 0 }}
              className="w-full max-w-lg h-full bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] shadow-xl flex flex-col rounded-2xl overflow-hidden"
            >
              <header className="p-4 md:p-5 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between">
                <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                  <Code className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Kiến trúc Đồng bộ Phòng học
                </h3>
                <button
                  onClick={() => setShowDeveloperGuide(false)}
                  className="text-xs text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#18201B]"
                >
                  Đóng
                </button>
              </header>

              <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-6 text-xs leading-relaxed text-[#30342F] dark:text-[#F1EFE6] custom-scrollbar">
                <section className="space-y-2">
                  <h4 className="font-semibold flex items-center gap-1.5 text-[#244B3B] dark:text-[#D5EBE1]">
                    <CheckCircle className="w-3.5 h-3.5 text-[#087D60]" /> 1. Đồng bộ trạng thái Pomodoro qua WebSockets
                  </h4>
                  <p className="text-[#858579] dark:text-[#9BA59B]">
                    Socket.io trung chuyển sự kiện thời gian và điều khiển phát nhạc Lofi giữa các thành viên trong cùng phòng học.
                  </p>
                  <pre className="bg-[#F3F1E6] dark:bg-[#141A16] p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-mono overflow-x-auto text-[#244B3B] dark:text-[#BCE2D1]">
{`socket.emit("join-room", roomId);
socket.on("timer:tick", ({ minutes, seconds }) => {
  setPomoMinutes(minutes);
  setPomoSeconds(seconds);
});`}
                  </pre>
                </section>

                <section className="space-y-2">
                  <h4 className="font-semibold flex items-center gap-1.5 text-[#244B3B] dark:text-[#D5EBE1]">
                    <CheckCircle className="w-3.5 h-3.5 text-[#087D60]" /> 2. Đồng bộ Bảng trắng cộng tác (Yjs CRDT)
                  </h4>
                  <p className="text-[#858579] dark:text-[#9BA59B]">
                    Tọa độ nét vẽ được đồng bộ không xung đột qua Yjs WebRTC để nhiều học viên cùng ghi chú và vẽ sơ đồ tư duy.
                  </p>
                </section>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
