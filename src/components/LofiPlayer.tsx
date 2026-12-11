import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Radio,
  Music,
  CloudRain,
  Waves,
  AlertCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export interface Track {
  id: string;
  title: string;
  genre: string;
  url: string;
  icon: "lofi" | "rain" | "baroque" | "ocean";
}

export const TRACKS: Track[] = [
  {
    id: "track-lofi",
    title: "Lofi Focus Beats",
    genre: "Lofi / Nhịp tập trung",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    icon: "lofi",
  },
  {
    id: "track-rain",
    title: "Ambient Rainy Night",
    genre: "Âm thanh tự nhiên",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
    icon: "rain",
  },
  {
    id: "track-baroque",
    title: "Classical Baroque for Focus",
    genre: "Cổ điển / Thư viện",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-8.mp3",
    icon: "baroque",
  },
  {
    id: "track-ocean",
    title: "Deep Ocean Waves Study",
    genre: "Sóng biển dịu nhẹ",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-12.mp3",
    icon: "ocean",
  },
];

interface LofiPlayerProps {
  roomId: string;
  isHost: boolean;
  socket: any;
}

export default function LofiPlayer({ roomId, isHost, socket }: LofiPlayerProps) {
  const [currentTrack, setCurrentTrack] = useState<Track>(TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.5);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const triggerFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  useEffect(() => {
    if (!socket || !roomId) return;

    socket.emit("join-room", roomId);

    socket.on("sync-music", (data: { trackUrl: string | null; isPlaying: boolean; progress: number }) => {
      if (data.trackUrl) {
        const foundTrack = TRACKS.find((t) => t.url === data.trackUrl);
        if (foundTrack) {
          setCurrentTrack(foundTrack);
        }
      }
      setIsPlaying(data.isPlaying);
      if (audioRef.current) {
        audioRef.current.currentTime = data.progress;
        if (data.isPlaying) {
          playAudioSafely();
        } else {
          audioRef.current.pause();
        }
      }
    });

    socket.on("play-music", (data: { trackUrl: string; progress: number }) => {
      const foundTrack = TRACKS.find((t) => t.url === data.trackUrl);
      if (foundTrack) {
        setCurrentTrack(foundTrack);
      }
      setIsPlaying(true);
      if (audioRef.current) {
        audioRef.current.currentTime = data.progress;
        playAudioSafely();
      }
      triggerFeedback("Trưởng phòng đã bật nhạc nền chung.");
    });

    socket.on("pause-music", () => {
      setIsPlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      triggerFeedback("Trưởng phòng đã tạm dừng nhạc nền.");
    });

    socket.on("change-track", (data: { trackUrl: string }) => {
      const foundTrack = TRACKS.find((t) => t.url === data.trackUrl);
      if (foundTrack) {
        setCurrentTrack(foundTrack);
        setIsPlaying(true);
        if (audioRef.current) {
          audioRef.current.currentTime = 0;
          playAudioSafely();
        }
        triggerFeedback(`Chuyển sang: ${foundTrack.title}`);
      }
    });

    return () => {
      socket.off("sync-music");
      socket.off("play-music");
      socket.off("pause-music");
      socket.off("change-track");
    };
  }, [socket, roomId]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.load();
      if (isPlaying) {
        playAudioSafely();
      }
    }
  }, [currentTrack.id]);

  const playAudioSafely = async () => {
    if (!audioRef.current) return;
    try {
      setAutoplayBlocked(false);
      await audioRef.current.play();
    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        setAutoplayBlocked(true);
        setIsPlaying(false);
      }
    }
  };

  const handleTogglePlay = () => {
    if (!isHost) {
      triggerFeedback("Chỉ Trưởng phòng (Host) mới có quyền bật/tắt nhạc.");
      return;
    }

    const nextState = !isPlaying;
    setIsPlaying(nextState);

    if (audioRef.current) {
      if (nextState) {
        playAudioSafely();
        if (socket) {
          socket.emit("host-play-music", {
            roomId,
            trackUrl: currentTrack.url,
            progress: audioRef.current.currentTime,
          });
        }
      } else {
        audioRef.current.pause();
        if (socket) {
          socket.emit("host-pause-music", { roomId });
        }
      }
    }
  };

  const handleSelectTrack = (track: Track) => {
    if (!isHost) {
      triggerFeedback("Chỉ Trưởng phòng mới có quyền đổi bản nhạc.");
      return;
    }

    setCurrentTrack(track);
    setIsPlaying(true);

    if (socket) {
      socket.emit("host-change-track", {
        roomId,
        trackUrl: track.url,
      });
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const handleAudioEnded = () => {
    if (isHost) {
      const currentIndex = TRACKS.findIndex((t) => t.id === currentTrack.id);
      const nextIndex = (currentIndex + 1) % TRACKS.length;
      handleSelectTrack(TRACKS[nextIndex]);
    }
  };

  const renderTrackIcon = (type: string, className = "w-4 h-4") => {
    switch (type) {
      case "rain":
        return <CloudRain className={className} />;
      case "baroque":
        return <Music className={className} />;
      case "ocean":
        return <Waves className={className} />;
      default:
        return <Radio className={className} />;
    }
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="w-full bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-4 relative">
      <audio
        ref={audioRef}
        src={currentTrack.url}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleAudioEnded}
        loop={!isHost}
      />

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] shrink-0">
              {renderTrackIcon(currentTrack.icon, "w-4 h-4")}
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
                {currentTrack.title}
              </h4>
              <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] truncate">
                {currentTrack.genre}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] shrink-0">
            <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? "bg-[#087D60]" : "bg-[#858579]"}`} />
            <span className="text-[#30342F] dark:text-[#F1EFE6] font-medium">
              {isHost ? "Trưởng phòng" : "Nghe chung"}
            </span>
          </div>
        </div>

        <AnimatePresence>
          {autoplayBlocked && (
            <motion.button
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              onClick={playAudioSafely}
              className="w-full flex items-center gap-2 p-2.5 rounded-xl bg-[#F6EEDF] border border-[#DFC99B] text-[#7A5418] text-xs font-medium text-left cursor-pointer"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Trình duyệt chặn tự động phát. Nhấn vào đây để kích hoạt âm thanh.</span>
            </motion.button>
          )}

          {feedbackMsg && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="text-xs text-center font-medium text-[#244B3B] dark:text-[#BCE2D1] bg-[#E4EEE9] dark:bg-[#23382E] py-1.5 rounded-lg"
            >
              {feedbackMsg}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5">
            <label className="block text-[11px] text-[#858579] font-medium mb-1">
              Bản nhạc tập trung
            </label>
            <select
              value={currentTrack.id}
              disabled={!isHost}
              onChange={(e) => {
                const selected = TRACKS.find((t) => t.id === e.target.value);
                if (selected) handleSelectTrack(selected);
              }}
              className={`w-full bg-[#F5F3E8] dark:bg-[#141A16] border text-xs text-[#30342F] dark:text-[#F1EFE6] px-3 py-1.5 rounded-xl outline-none transition-colors ${
                isHost
                  ? "border-[#E7E5DB] dark:border-[#2B3730] cursor-pointer focus:border-[#087D60]"
                  : "border-[#E7E5DB]/60 text-[#858579] cursor-not-allowed"
              }`}
            >
              {TRACKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex flex-col items-center justify-center space-y-1">
            <span className="block text-[11px] text-[#858579] font-medium">Phát nhạc phòng</span>
            <div className="flex items-center gap-3">
              <button
                onClick={handleTogglePlay}
                className={`p-2 rounded-xl transition-colors flex items-center justify-center shrink-0 cursor-pointer ${
                  isHost
                    ? "bg-[#087D60] text-white hover:bg-[#244B3B]"
                    : "bg-[#F5F3E8] dark:bg-[#141A16] text-[#858579] border border-[#E7E5DB] dark:border-[#2B3730]"
                }`}
                title={isHost ? (isPlaying ? "Tạm dừng" : "Phát nhạc") : "Trạng thái phát nhạc"}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>

              <div className="flex items-end gap-0.5 h-5 w-16 px-1">
                {[...Array(7)].map((_, i) => (
                  <motion.div
                    key={i}
                    className="w-1.5 bg-[#087D60] dark:bg-[#17A17D] rounded-full"
                    style={{ height: "4px" }}
                    animate={isPlaying ? { height: ["4px", "16px", "7px", "18px", "4px"] } : { height: "4px" }}
                    transition={
                      isPlaying
                        ? { duration: 1.2, repeat: Infinity, ease: "easeInOut", delay: i * 0.14 }
                        : {}
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="md:col-span-3 flex flex-col space-y-1">
            <span className="block text-[11px] text-[#858579] font-medium">Âm lượng</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsMuted(!isMuted)}
                className="text-[#858579] hover:text-[#087D60] transition-colors cursor-pointer shrink-0"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  setIsMuted(false);
                }}
                className="w-full h-1.5 bg-[#E4EEE9] rounded-lg appearance-none cursor-pointer accent-[#087D60]"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1 border-t border-[#E7E5DB] dark:border-[#2B3730] pt-2">
          <div className="w-full h-1.5 bg-[#E4EEE9] dark:bg-[#23382E] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#087D60] dark:bg-[#17A17D] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#858579]">
            <span>
              {Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2, "0")}
            </span>
            <span>
              {duration ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}` : "--:--"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
