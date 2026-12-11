import React, { useState, useEffect } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
  Bell,
  Database,
  CloudLightning,
  AlertCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { dbService, Todo, CalendarEvent } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import { localDataProvider } from "../../../data/LocalDataProvider";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EditorialCard, EditorialBadge } from "../../../components/ui/EditorialPrimitives";

const CALENDAR_SUBJECTS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

interface CalendarPageProps {
  onOpenAuth?: () => void;
}

export default function CalendarPage({ onOpenAuth }: CalendarPageProps = {}) {
  const {
    status: authStatus,
    mode: authMode,
    user: authUser,
    isDemoMode,
    supabaseConfigured,
    sessionEpoch,
  } = useAuth();
  const requiresSupabaseAuth =
    (supabaseConfigured || authMode === "misconfigured") && !isDemoMode;
  const isBlockedByAuth = requiresSupabaseAuth
    ? isAuthBlockedStatus(authStatus)
    : authStatus === "INITIALIZING" ||
      authStatus === "CONFIGURATION_ERROR" ||
      authStatus === "PROFILE_LOADING" ||
      authStatus === "PROFILE_ERROR";

  const [todos, setTodos] = useState<Todo[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [currentDate, setCurrentDate] = useState<Date>(new Date());

  const [selectedDayString, setSelectedDayString] = useState<string | null>(null);
  const [showEventModal, setShowEventModal] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newTime, setNewTime] = useState<string>("09:00");
  const [newSubject, setNewSubject] = useState<string>("Toán học");
  const [newNotes, setNewNotes] = useState<string>("");

  useEffect(() => {
    let active = true;
    setSyncError(null);

    if (authStatus === "INITIALIZING" || authStatus === "PROFILE_LOADING") {
      setIsLoading(true);
      return () => {
        active = false;
      };
    }

    if (isBlockedByAuth) {
      setTodos([]);
      setEvents([]);
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    async function initCalendarData() {
      setIsLoading(true);
      try {
        if (isDemoMode) {
          const [demoTodos, demoEvents] = await Promise.all([
            localDataProvider.listTodos(),
            localDataProvider.listCalendarEvents(),
          ]);
          if (!active) return;
          setTodos(
            demoTodos.map((t) => ({
              id: t.id,
              title: t.title,
              is_completed: t.completed,
              deadline: t.dueDate,
              priority: t.priority,
              created_at: t.createdAt,
            }))
          );
          setEvents(
            demoEvents.map((ev) => ({
              id: ev.id,
              title: ev.title,
              event_date: ev.date,
              time: ev.time,
              notes: ev.subject ? `Môn: ${ev.subject}` : undefined,
              created_at: ev.createdAt,
            }))
          );
          return;
        }

        const [fetchedTodos, fetchedEvents] = await Promise.all([
          dbService.getTodos(),
          dbService.getCalendarEvents(authUser?.id),
        ]);
        if (active) {
          setTodos(fetchedTodos);
          setEvents(fetchedEvents);
        }
      } catch (err) {
        if (active) {
          setSyncError(
            err instanceof Error ? err.message : "Không thể tải dữ liệu lịch học tập."
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    initCalendarData();

    return () => {
      active = false;
    };
  }, [authStatus, authUser?.id, isBlockedByAuth, isDemoMode, sessionEpoch]);

  const syncEvents = async (updated: CalendarEvent[]) => {
    setEvents(updated);
    setSyncError(null);
    if (isDemoMode) return;
    try {
      await dbService.saveCalendarEvents(updated, authUser?.id);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : "Không thể lưu sự kiện lịch học."
      );
    }
  };

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const prevTotalDays = new Date(year, month, 0).getDate();

    const days: { date: Date; isCurrentMonth: boolean; dateString: string }[] = [];

    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevTotalDays - i);
      days.push({
        date: d,
        isCurrentMonth: false,
        dateString: d.toISOString().split("T")[0],
      });
    }

    for (let i = 1; i <= totalDays; i++) {
      const d = new Date(year, month, i);
      days.push({
        date: d,
        isCurrentMonth: true,
        dateString: d.toISOString().split("T")[0],
      });
    }

    const remainingCells = 42 - days.length;
    for (let i = 1; i <= remainingCells; i++) {
      const d = new Date(year, month + 1, i);
      days.push({
        date: d,
        isCurrentMonth: false,
        dateString: d.toISOString().split("T")[0],
      });
    }

    return days;
  };

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const handleJumpToToday = () => {
    setCurrentDate(new Date());
  };

  const handleDayClick = (dayString: string) => {
    setSelectedDayString(dayString);
    setShowEventModal(true);
  };

  const handleAddEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !selectedDayString) return;

    if (isDemoMode) {
      try {
        const created = await localDataProvider.upsertCalendarEvent({
          title: newTitle.trim(),
          date: selectedDayString,
          time: newTime,
          subject: newSubject,
          eventType: "study",
        });
        const newEvent: CalendarEvent = {
          id: created.id,
          title: created.title,
          event_date: created.date,
          time: created.time,
          notes: newNotes.trim() || `Môn: ${created.subject}`,
          created_at: created.createdAt,
        };
        setEvents((prev) => [...prev, newEvent]);
        setNewTitle("");
        setNewTime("09:00");
        setNewNotes("");
        setShowEventModal(false);
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "Không thể lưu sự kiện lịch học."
        );
      }
      return;
    }

    const newEvent: CalendarEvent = {
      id: `event-${Date.now()}`,
      title: newTitle.trim(),
      event_date: selectedDayString,
      time: newTime,
      notes: newNotes.trim() || undefined,
      created_at: new Date().toISOString(),
    };

    const updated = [...events, newEvent];
    await syncEvents(updated);

    setNewTitle("");
    setNewTime("09:00");
    setNewNotes("");
    setShowEventModal(false);
  };

  const handleDeleteEvent = async (id: string) => {
    const updated = events.filter((ev) => ev.id !== id);
    if (isDemoMode) {
      setEvents(updated);
      await localDataProvider.deleteCalendarEvent(id);
      return;
    }
    await syncEvents(updated);
  };

  const daysInGrid = getDaysInMonth(currentDate);

  const monthNames = [
    "Tháng Một",
    "Tháng Hai",
    "Tháng Ba",
    "Tháng Tư",
    "Tháng Năm",
    "Tháng Sáu",
    "Tháng Bảy",
    "Tháng Tám",
    "Tháng Chín",
    "Tháng Mười",
    "Tháng Mười Một",
    "Tháng Mười Hai",
  ];
  const currentMonthLabel = `${monthNames[currentDate.getMonth()]}, ${currentDate.getFullYear()}`;

  const getTodosForDate = (dateString: string) => {
    return todos.filter((todo) => {
      if (!todo.deadline) return false;
      return todo.deadline.split("T")[0] === dateString;
    });
  };

  const getEventsForDate = (dateString: string) => {
    return events.filter((ev) => ev.event_date === dateString);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden text-[#30342F] dark:text-[#F1EFE6] p-4 md:p-6 lg:p-8 transition-colors duration-200">
      {/* HEADER */}
      <header className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E7E5DB] dark:border-[#2B3730] pb-5 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <h1 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6]">
              Lịch Học Tập
            </h1>
            {authStatus === "CONFIGURATION_ERROR" || authMode === "misconfigured" ? (
              <EditorialBadge tone="rose">
                <AlertCircle className="w-3 h-3" /> Lỗi cấu hình Supabase
              </EditorialBadge>
            ) : authStatus === "AUTHENTICATED" && !isDemoMode && supabaseConfigured ? (
              <EditorialBadge tone="sage">
                <Database className="w-3 h-3" /> Đã đồng bộ Cloud
              </EditorialBadge>
            ) : isDemoMode ? (
              <EditorialBadge tone="amber">
                <CloudLightning className="w-3 h-3" /> Chế độ Demo cục bộ
              </EditorialBadge>
            ) : authStatus === "INITIALIZING" || authStatus === "PROFILE_LOADING" ? (
              <EditorialBadge tone="neutral">
                <CloudLightning className="w-3 h-3" /> Đang xác thực...
              </EditorialBadge>
            ) : (
              <EditorialBadge tone="neutral">
                <CloudLightning className="w-3 h-3" /> Chưa đăng nhập
              </EditorialBadge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] mt-1.5">
            Tự động hiển thị các kế hoạch có hạn hoàn thành và nhắc nhở lịch học. Nhấp vào từng ngày để thêm lịch.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleJumpToToday}
            className="px-3.5 py-2 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] rounded-xl text-xs font-medium hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] transition-colors cursor-pointer"
          >
            Hôm nay
          </button>

          <div className="flex items-center bg-[#FCFCF9] dark:bg-[#1E2721] p-1 border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] hover:bg-[#F3F1E6] dark:hover:bg-[#23382E] transition-colors cursor-pointer"
              title="Tháng trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] px-3 min-w-[130px] text-center">
              {currentMonthLabel}
            </span>
            <button
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] hover:bg-[#F3F1E6] dark:hover:bg-[#23382E] transition-colors cursor-pointer"
              title="Tháng sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {syncError && (
        <div className="mb-4 rounded-xl border border-[#E8C5C0] bg-[#F9E8E6] px-4 py-2.5 text-xs text-[#9E382E] flex items-center justify-between gap-2 shrink-0">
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

      {isBlockedByAuth ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="max-w-xl w-full">
            <AuthStateNotice
              onOpenAuth={onOpenAuth}
              requireSupabaseInDemo={requiresSupabaseAuth}
              title="Đăng nhập để đồng bộ Lịch học tập"
              unauthenticatedMessage="Lịch học tập và hạn hoàn thành công việc được đồng bộ riêng theo tài khoản Supabase của bạn."
            />
          </div>
        </div>
      ) : (
      /* WORKSPACE LAYOUT */
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0 overflow-y-auto">
        {/* LEFT: MONTHLY GRID */}
        <EditorialCard padding="sm" className="lg:col-span-8 flex flex-col min-h-[420px]">
          <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B] shrink-0">
            <div>CN</div>
            <div>T2</div>
            <div>T3</div>
            <div>T4</div>
            <div>T5</div>
            <div>T6</div>
            <div>T7</div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 flex-1 min-h-0">
            {isLoading ? (
              <div className="col-span-7 flex flex-col items-center justify-center text-[#858579] text-xs py-20 gap-2">
                <div className="w-5 h-5 border-2 border-[#087D60] border-t-transparent rounded-full animate-spin" />
                <span>Đang tải dữ liệu lịch học...</span>
              </div>
            ) : (
              daysInGrid.map((dayItem, index) => {
                const dayTodos = getTodosForDate(dayItem.dateString);
                const dayEvents = getEventsForDate(dayItem.dateString);
                const totalIndicators = dayTodos.length + dayEvents.length;
                const isToday = new Date().toISOString().split("T")[0] === dayItem.dateString;

                return (
                  <div
                    key={`${dayItem.dateString}-${index}`}
                    onClick={() => handleDayClick(dayItem.dateString)}
                    className={`min-h-[64px] md:min-h-[86px] p-2 rounded-xl border flex flex-col justify-between cursor-pointer transition-colors group ${
                      isToday
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] dark:border-[#17A17D]"
                        : dayItem.isCurrentMonth
                        ? "bg-[#F3F1E6]/70 dark:bg-[#18201B] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/40"
                        : "bg-[#F5F3E8]/50 dark:bg-[#141A16]/60 border-transparent opacity-45"
                    }`}
                  >
                    <div className="flex justify-between items-center shrink-0">
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold ${
                          isToday
                            ? "text-[#087D60] dark:text-[#55C7A6]"
                            : "text-[#30342F] dark:text-[#F1EFE6]"
                        }`}
                      >
                        {dayItem.date.getDate()}
                      </span>
                      <Plus className="w-3 h-3 text-[#087D60] dark:text-[#55C7A6] opacity-0 group-hover:opacity-100 transition-opacity hidden md:block" />
                    </div>

                    <div className="space-y-1 mt-1.5 overflow-hidden flex-1 flex flex-col justify-end">
                      {dayTodos.slice(0, 2).map((todo) => (
                        <div
                          key={todo.id}
                          className={`text-[9px] px-1.5 py-0.5 rounded font-medium truncate border ${
                            todo.is_completed
                              ? "bg-[#F3F1E6] dark:bg-[#18201B] border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] line-through"
                              : todo.priority === "high"
                              ? "bg-[#F9E8E6] dark:bg-[#35201E] border-[#E8C5C0] dark:border-[#59322F] text-[#9E382E] dark:text-[#F0ABA4]"
                              : todo.priority === "medium"
                              ? "bg-[#F6EEDF] dark:bg-[#332A1C] border-[#DFC99B] dark:border-[#534227] text-[#7A5418] dark:text-[#E9C98E]"
                              : "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/20 text-[#244B3B] dark:text-[#BCE2D1]"
                          }`}
                          title={`Kế hoạch: ${todo.title}`}
                        >
                          {todo.title}
                        </div>
                      ))}

                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className="text-[9px] px-1.5 py-0.5 rounded font-medium truncate bg-[#087D60]/10 dark:bg-[#17A17D]/20 border border-[#087D60]/25 text-[#244B3B] dark:text-[#BCE2D1]"
                          title={`Lịch: ${ev.time ? `[${ev.time}] ` : ""}${ev.title}`}
                        >
                          {ev.time ? `${ev.time} · ` : ""}
                          {ev.title}
                        </div>
                      ))}

                      {totalIndicators > 4 && (
                        <div className="text-[9px] text-center text-[#858579] font-medium">
                          +{totalIndicators - 4} mục khác
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </EditorialCard>

        {/* RIGHT: PLANNED REMINDERS */}
        <EditorialCard padding="sm" className="lg:col-span-4 flex flex-col min-h-[300px] space-y-4">
          <div className="border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Danh sách Lịch học
            </h3>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-0.5">
              Các buổi học và nhắc nhở đã lên lịch.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 custom-scrollbar">
            {events.length === 0 ? (
              <div className="text-center py-12 flex flex-col items-center justify-center p-4 text-[#858579] dark:text-[#9BA59B]">
                <CalendarIcon className="w-8 h-8 opacity-40 mb-2" />
                <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có lịch học nào
                </p>
                <p className="text-[11px] mt-1 text-center">
                  Nhấp vào một ngày bất kỳ trên lịch tháng để tạo lịch nhắc mới.
                </p>
              </div>
            ) : (
              [...events]
                .sort((a, b) => {
                  const dateA = new Date(`${a.event_date}T${a.time || "00:00"}`);
                  const dateB = new Date(`${b.event_date}T${b.time || "00:00"}`);
                  return dateA.getTime() - dateB.getTime();
                })
                .map((ev) => {
                  const dateObj = new Date(ev.event_date);
                  const isUpcoming = dateObj.getTime() >= Date.now() - 24 * 60 * 60 * 1000;

                  return (
                    <div
                      key={ev.id}
                      className={`p-3.5 rounded-xl border flex flex-col gap-2 relative group ${
                        isUpcoming
                          ? "bg-[#E4EEE9]/50 dark:bg-[#23382E]/50 border-[#087D60]/20 dark:border-[#17A17D]/30"
                          : "bg-[#F3F1E6] dark:bg-[#18201B] border-[#E7E5DB] dark:border-[#2B3730] opacity-65"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] line-clamp-1">
                          {ev.title}
                        </h4>
                        <button
                          onClick={() => handleDeleteEvent(ev.id)}
                          className="p-1 rounded text-[#858579] hover:text-[#9E382E] dark:hover:text-[#F0ABA4] opacity-75 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                          title="Xóa lịch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                        <span className="flex items-center gap-1">
                          <CalendarIcon className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
                          {dateObj.toLocaleDateString("vi-VN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </span>
                        {ev.time && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
                            {ev.time}
                          </span>
                        )}
                      </div>

                      {ev.notes && (
                        <p className="text-[11px] bg-[#FCFCF9] dark:bg-[#1E2721] p-2.5 border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg text-[#30342F] dark:text-[#F1EFE6] leading-relaxed break-words select-text">
                          {ev.notes}
                        </p>
                      )}
                    </div>
                  );
                })
            )}
          </div>
        </EditorialCard>
      </div>
      )}

      {/* CREATE EVENT MODAL */}
      <AnimatePresence>
        {showEventModal && selectedDayString && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl overflow-hidden shadow-lg"
            >
              <header className="px-5 py-4 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between">
                <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Lên kế hoạch lịch học
                </h3>
                <button
                  onClick={() => setShowEventModal(false)}
                  className="text-xs text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer px-2 py-1 rounded-lg"
                >
                  Đóng
                </button>
              </header>

              <form onSubmit={handleAddEventSubmit} className="p-5 space-y-4">
                <div className="p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/20 text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                  Ngày chọn:{" "}
                  <span className="font-semibold">
                    {new Date(selectedDayString).toLocaleDateString("vi-VN", {
                      weekday: "long",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                    Tiêu đề buổi học
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ví dụ: Ôn tập Chương II Động lực học"
                    className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                      Thời gian bắt đầu
                    </label>
                    <input
                      type="time"
                      required
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                      Môn học
                    </label>
                    <select
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60]"
                    >
                      {CALENDAR_SUBJECTS.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                    Ghi chú
                  </label>
                  <textarea
                    rows={3}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Nội dung trọng tâm hoặc tài liệu cần chuẩn bị..."
                    className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60] resize-none"
                  />
                </div>

                <div className="pt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowEventModal(false)}
                    className="px-4 py-2 hover:bg-[#F3F1E6] dark:hover:bg-[#23382E] rounded-xl text-xs font-medium text-[#858579] dark:text-[#9BA59B] cursor-pointer"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    Lưu lịch học
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
