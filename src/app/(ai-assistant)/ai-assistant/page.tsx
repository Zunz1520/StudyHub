import React, { useState, useRef, useEffect } from "react";
import { createWorker } from "tesseract.js";
import ReactMarkdown from "react-markdown";
import {
  Upload,
  FileText,
  BrainCircuit,
  Send,
  Sparkles,
  ArrowRight,
  Image as ImageIcon,
  Loader2,
  CheckCircle,
  AlertCircle,
  BookOpen,
  Trash2,
  X,
  RefreshCw,
  GraduationCap,
  ShieldCheck,
  HelpCircle,
  Lightbulb,
  History,
  Plus,
  ThumbsUp,
  ThumbsDown,
  CheckSquare,
  Edit3,
  Check,
  Crown,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EditorialBadge } from "../../../components/ui/EditorialPrimitives";
import { localDataProvider } from "../../../data/LocalDataProvider";
import { isFeatureEnabledForTier } from "../../../data/DemoSubscriptionService";
import type { AiIntentType, SubscriptionTierId } from "../../../data/demoTypes";
import {
  tutorApi,
  type TutorMode,
  type SourceMode,
  type ResolvedSourceCitation,
  type PracticeItem,
  type SocraticStepInfo,
  type ExplanationBlocks,
  type TutorConversationSummary,
} from "../../../lib/tutorApi";
import { canonicalizeSubject } from "../../../../server/learning/subjectTaxonomy";
import { getGradeScopeBadge } from "../../../config/curriculumScope";

interface StructuredMessageMeta {
  resolvedSources: ResolvedSourceCitation[];
  relatedTopics: string[];
  suggestedQuestion: string | null;
  mode: TutorMode;
  intent?: AiIntentType;
  socraticStep?: SocraticStepInfo | null;
  explanationBlocks?: ExplanationBlocks | null;
  practiceItem?: PracticeItem | null;
}

interface TutorRetryRequest {
  prompt: string;
  mode: TutorMode;
  sourceMode: SourceMode;
  intentOverride?: AiIntentType;
  ocrText: string;
  imagePreview?: string;
  imageMimeType?: string;
  difficulty: "easy" | "medium" | "hard";
}

type MessageRetryAction =
  | { kind: "chat"; request: TutorRetryRequest }
  | { kind: "hint"; question: string }
  | { kind: "practice"; practiceId: string };

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  ocrReference?: string;
  imagePreview?: string;
  meta?: StructuredMessageMeta;
  isStreaming?: boolean;
  feedbackSent?: string;
  retryAction?: MessageRetryAction;
}

const SUBJECT_OPTIONS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
];

const GRADE_OPTIONS = [6, 7, 8, 9, 10, 11, 12];

const TEXTBOOK_SERIES_OPTIONS = [
  "GDPT 2018 – Kết nối tri thức",
  "GDPT 2018 – Chân trời sáng tạo",
  "GDPT 2018 – Cánh diều",
];

const MODE_OPTIONS: Array<{ id: TutorMode; label: string; desc: string }> = [
  { id: "tutor", label: "Gia sư", desc: "Hướng dẫn từng bước từ cơ bản đến nâng cao" },
  { id: "socratic", label: "Socratic", desc: "Đặt câu hỏi gợi mở giúp bạn tự suy luận" },
  { id: "explain", label: "Giải thích", desc: "Khái niệm, công thức, đơn vị SI & lỗi sai" },
  { id: "practice", label: "Luyện tập", desc: "Sinh câu hỏi rèn luyện & chấm đáp án chuẩn" },
];

const SOURCE_MODE_OPTIONS: Array<{ id: SourceMode; label: string }> = [
  { id: "tutor", label: "Tài liệu + Hồ sơ" },
  { id: "grounded", label: "Chỉ tài liệu StudyHub" },
  { id: "general", label: "Kiến thức tổng quát" },
];

interface AIAssistantPageProps {
  onOpenAuth?: () => void;
  onNavigatePricing?: () => void;
}

const buildWelcomeMessage = (subject: string, grade: number | null, textbookSeries: string): Message => ({
  id: "welcome",
  role: "assistant",
  content:
    `Xin chào! Mình là **StudyHub AI Tutor**, trợ lý học tập cho chương trình GDPT 2018 (${subject || "Tự nhận diện môn"} · ${grade ? `Lớp ${grade}` : "Chưa chọn lớp"} · ${textbookSeries}).\n\nBạn có thể chọn môn học hoặc để AI nhận diện môn từ câu hỏi, chọn khối lớp và một trong 4 chế độ học (**Gia sư**, **Socratic**, **Giải thích**, **Luyện tập**) ở thanh trên để bắt đầu!`,
  timestamp: new Date(),
});

export default function AIAssistantPage({
  onOpenAuth,
  onNavigatePricing,
}: AIAssistantPageProps = {}) {
  const {
    status: authStatus,
    mode: authMode,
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

  const [leftTab, setLeftTab] = useState<"ocr" | "history">("ocr");

  const [_selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>("");
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [isProcessingOcr, setIsProcessingOcr] = useState<boolean>(false);
  const [extractedText, setExtractedText] = useState<string>("");
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [subject, setSubject] = useState<string>("");
  const [grade, setGrade] = useState<number | null>(null);
  const [textbookSeries, setTextbookSeries] = useState<string>("GDPT 2018 – Kết nối tri thức");
  const [lessons, setLessons] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>("");

  const [tutorMode, setTutorMode] = useState<TutorMode>("tutor");
  const [sourceMode, setSourceMode] = useState<SourceMode>("tutor");
  const [practiceDifficulty, setPracticeDifficulty] = useState<"easy" | "medium" | "hard">("medium");

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<TutorConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState<boolean>(false);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState<string>("");

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Xin chào! Mình là **StudyHub AI Tutor**, trợ lý học tập cho chương trình GDPT 2018.\n\nBạn có thể chọn môn học hoặc để AI nhận diện môn từ câu hỏi, chọn khối lớp và một trong 4 chế độ học (**Gia sư**, **Socratic**, **Giải thích**, **Luyện tập**) ở thanh trên để bắt đầu!",
      timestamp: new Date(),
    },
  ]);

  const [inputValue, setInputValue] = useState<string>("");
  const [isAiResponding, setIsAiResponding] = useState<boolean>(false);
  const [isRequestingHint, setIsRequestingHint] = useState<boolean>(false);
  const [selectedChatImage, setSelectedChatImage] = useState<string | null>(null);
  const [selectedChatImageMime, setSelectedChatImageMime] = useState<string | null>(null);
  const [confirmResetChat, setConfirmResetChat] = useState<boolean>(false);
  const [activeTier, setActiveTier] = useState<SubscriptionTierId>("FREE");
  const [tierUpsellNotice, setTierUpsellNotice] = useState<string | null>(null);

  // Interactive Practice State keyed by practiceId
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, string>>({});
  const [practiceShowHint, setPracticeShowHint] = useState<Record<string, boolean>>({});
  const [practiceVerifying, setPracticeVerifying] = useState<Record<string, boolean>>({});
  const [practiceResults, setPracticeResults] = useState<
    Record<string, { isCorrect: boolean; correctAnswer: string; explanation: string; note: string }>
  >({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const streamIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const contextEpochRef = useRef(0);

  const invalidatePendingAiResponse = () => {
    contextEpochRef.current += 1;
    if (streamIntervalRef.current) {
      clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }
    setIsAiResponding(false);
  };

  const resetChatForContext = (nextSubject: string, nextGrade: number | null) => {
    invalidatePendingAiResponse();
    setConversationId(null);
    setSelectedLessonId("");
    setPracticeAnswers({});
    setPracticeShowHint({});
    setPracticeVerifying({});
    setPracticeResults({});
    setMessages([buildWelcomeMessage(nextSubject, nextGrade, textbookSeries)]);
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAiResponding]);

  useEffect(() => {
    return () => {
      if (streamIntervalRef.current) clearInterval(streamIntervalRef.current);
    };
  }, []);

  // Reset conversation & curriculum state when auth session epoch changes
  useEffect(() => {
    contextEpochRef.current += 1;
    if (streamIntervalRef.current) {
      clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }
    setIsAiResponding(false);
    setConversationId(null);
    setConversations([]);
    setLessons([]);
    setSelectedLessonId("");
    setPracticeAnswers({});
    setPracticeShowHint({});
    setPracticeVerifying({});
    setPracticeResults({});
    setMessages([buildWelcomeMessage(subject, grade, textbookSeries)]);
  }, [sessionEpoch]);

  // Load subscription tier in Demo Mode
  useEffect(() => {
    let active = true;
    if (!isDemoMode) {
      setActiveTier("PRO");
      return;
    }
    localDataProvider
      .getSubscriptionState()
      .then((sub) => {
        if (active) setActiveTier(sub.activeTier);
      })
      .catch(() => {
        if (active) setActiveTier("FREE");
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, sessionEpoch]);

  // Load curriculum lessons when authenticated and subject/grade/session change
  useEffect(() => {
    let active = true;
    (async () => {
      if (authStatus !== "AUTHENTICATED" || (!supabaseConfigured && !isDemoMode)) {
        if (active) {
          setLessons([]);
          setSelectedLessonId("");
        }
        return;
      }
      try {
        const loadedLessons =
          subject && grade !== null ? await tutorApi.getCurriculumLessons(subject, grade) : [];
        if (active) {
          setLessons(loadedLessons);
        }
      } catch (err) {
        if ((err as any)?.name === "AbortError") return;
        if (active) {
          setLessons([]);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [subject, grade, authStatus, isDemoMode, supabaseConfigured, sessionEpoch]);

  const refreshConversations = async () => {
    if (authStatus !== "AUTHENTICATED" || (!supabaseConfigured && !isDemoMode)) {
      setConversations([]);
      return;
    }
    setLoadingConversations(true);
    try {
      const list = await tutorApi.listConversations();
      setConversations(list);
    } catch (err) {
      if ((err as any)?.name !== "AbortError") {
        console.warn("Could not load conversations:", err);
      }
    } finally {
      setLoadingConversations(false);
    }
  };

  useEffect(() => {
    refreshConversations();
  }, [authStatus, isDemoMode, supabaseConfigured, sessionEpoch]);

  const handleLoadConversation = async (convId: string) => {
    invalidatePendingAiResponse();
    setPracticeAnswers({});
    setPracticeShowHint({});
    setPracticeVerifying({});
    setPracticeResults({});
    const requestContextEpoch = contextEpochRef.current;
    try {
      const detail = await tutorApi.getConversationDetail(convId);
      if (requestContextEpoch !== contextEpochRef.current) return;
      setConversationId(detail.conversation.id);
      if (detail.conversation.mode) setTutorMode(detail.conversation.mode);
      if (detail.conversation.source_mode) setSourceMode(detail.conversation.source_mode);
      const storedSubject = detail.conversation.subject_id || "";
      setSubject(canonicalizeSubject(storedSubject) || storedSubject);
      setGrade(detail.conversation.grade ?? null);
      setSelectedLessonId(detail.conversation.lesson_id || "");

      const loadedMessages: Message[] = detail.messages
        .filter(
          (m) =>
            !(
              m.role === "assistant" &&
              m.metadata?.aiEngineMode === "local_fallback"
            )
        )
        .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: new Date(m.created_at),
        meta:
          m.role === "assistant"
            ? {
                resolvedSources: Array.isArray(m.citations) ? m.citations : [],
                relatedTopics: Array.isArray(m.metadata?.relatedTopics) ? m.metadata.relatedTopics : [],
                suggestedQuestion: m.metadata?.suggestedQuestion || null,
                mode: m.mode || detail.conversation.mode || "tutor",
                intent: m.metadata?.intent,
                socraticStep: m.metadata?.socraticStep || null,
                explanationBlocks: m.metadata?.explanationBlocks || null,
                practiceItem: m.metadata?.practiceItem || null,
              }
            : undefined,
        }));

      setMessages(loadedMessages.length > 0 ? loadedMessages : []);
    } catch (err: any) {
      console.error("Failed to load conversation:", err);
    }
  };

  const handleRenameConversation = async (convId: string) => {
    if (!editingConvTitle.trim()) {
      setEditingConvId(null);
      return;
    }
    try {
      await tutorApi.renameConversation(convId, editingConvTitle.trim());
      setEditingConvId(null);
      refreshConversations();
    } catch (err) {
      console.error("Rename failed:", err);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await tutorApi.deleteConversation(convId);
      if (conversationId === convId) {
        resetChatHistory();
      }
      refreshConversations();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const handleFileChange = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setOcrError("Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, JPEG).");
      return;
    }
    setOcrError(null);
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(reader.result as string);
      runOcr(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const runOcr = async (imageSrc: string) => {
    setIsProcessingOcr(true);
    setOcrProgress(0);
    setOcrStatus("Đang khởi tạo bộ quét chữ OCR...");
    setExtractedText("");

    try {
      const worker = await createWorker("vie+eng", undefined, {
        logger: (m: any) => {
          if (m.status === "recognizing text") {
            setOcrStatus("Đang nhận diện văn bản tiếng Việt & Anh...");
            setOcrProgress(Math.round(m.progress * 100));
          } else if (m.status === "loading language traineddata") {
            setOcrStatus("Đang tải dữ liệu ngôn ngữ...");
            setOcrProgress(30);
          } else {
            setOcrStatus("Đang xử lý hình ảnh...");
          }
        },
      });

      const ret = await worker.recognize(imageSrc);
      const text = ret.data.text.trim();
      if (text) {
        setExtractedText(text);
        setOcrStatus("Hoàn thành quét OCR");
      } else {
        setExtractedText("");
        setOcrStatus("Không phát hiện văn bản rõ nét trong ảnh.");
      }
      await worker.terminate();
    } catch (error: any) {
      console.error("OCR Error:", error);
      setOcrStatus("Không thể quét OCR hình ảnh này.");
    } finally {
      setIsProcessingOcr(false);
    }
  };

  const clearOcr = () => {
    setSelectedFile(null);
    setImagePreview(null);
    setExtractedText("");
    setOcrStatus("");
    setOcrProgress(0);
    setOcrError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const askAiToSolve = () => {
    if (!extractedText) return;
    setInputValue(
      tutorMode === "socratic"
        ? "Hãy gợi mở từng bước giúp mình tự giải bài này:\n\n" + extractedText
        : "Hãy phân tích và giải thích đề bài này:\n\n" + extractedText
    );
  };

  const handleSendMessage = async (
    e?: React.FormEvent,
    overridePrompt?: string,
    intentOverride?: AiIntentType,
    retryRequest?: TutorRetryRequest
  ) => {
    if (e) e.preventDefault();
    const candidatePrompt = (retryRequest?.prompt ?? overridePrompt ?? inputValue).trim();
    const activeMode =
      retryRequest?.mode ??
      (intentOverride === "generate_quiz" ? "practice" : tutorMode);
    const activeSourceMode = retryRequest?.sourceMode ?? sourceMode;
    const activeIntentOverride = retryRequest?.intentOverride ?? intentOverride;
    const currentOcrRef = retryRequest?.ocrText ?? extractedText;
    const currentImgPreview = retryRequest
      ? retryRequest.imagePreview
      : selectedChatImage || undefined;
    const currentImgMime = retryRequest
      ? retryRequest.imageMimeType
      : selectedChatImageMime;
    const activeDifficulty = retryRequest?.difficulty ?? practiceDifficulty;
    if (!candidatePrompt && !currentImgPreview && activeMode !== "practice" && !activeIntentOverride) return;
    if (isAiResponding) return;
    const requestContextEpoch = contextEpochRef.current;
    setTierUpsellNotice(null);

    if (!overridePrompt) setInputValue("");
    setSelectedChatImage(null);
    setSelectedChatImageMime(null);

    const effectivePrompt =
      candidatePrompt ||
      (activeMode === "practice"
        ? `Tạo câu hỏi luyện tập mức độ ${activeDifficulty} về ${
            lessons.find((l) => l.id === selectedLessonId)?.title || subject
          }`
        : "Giải bài tập từ hình ảnh tải lên");

    const userMessage: Message = {
      id: Math.random().toString(),
      role: "user",
      content: effectivePrompt,
      timestamp: new Date(),
      ocrReference: currentOcrRef || undefined,
      imagePreview: currentImgPreview,
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsAiResponding(true);

    try {
      let base64Data = "";
      if (currentImgPreview && currentImgPreview.includes("base64,")) {
        base64Data = currentImgPreview.split("base64,")[1];
      }

      if (isBlockedByAuth) {
        throw new Error("Vui lòng đăng nhập tài khoản hợp lệ để sử dụng AI Tutor và lưu lịch sử hội thoại.");
      }

      const selectedLessonObj = lessons.find((l) => l.id === selectedLessonId);

      // Call Hybrid AI / Tutor Orchestrator when authenticated with Supabase or Demo Mode
      if (authStatus === "AUTHENTICATED" && (supabaseConfigured || isDemoMode)) {
        const data = await tutorApi.sendTutorMessage({
          message: effectivePrompt,
          conversationId,
          mode: activeMode,
          sourceMode: activeSourceMode,
          subject,
          grade,
          textbookSeries,
          lessonId: selectedLessonId || null,
          topicTitle: selectedLessonObj?.title || null,
          ocrText: currentOcrRef || undefined,
          imageBase64: base64Data || undefined,
          imageMimeType: currentImgMime || undefined,
          difficulty: activeDifficulty,
          intentOverride: activeIntentOverride,
        });

        if (requestContextEpoch !== contextEpochRef.current) return;
        setConversationId(data.conversationId);
        refreshConversations();

        const meta: StructuredMessageMeta = {
          resolvedSources: data.resolvedSources,
          relatedTopics: data.relatedTopics,
          suggestedQuestion: data.suggestedQuestion,
          mode: data.mode,
          intent: data.intent,
          socraticStep: data.socraticStep,
          explanationBlocks: data.explanationBlocks,
          practiceItem: data.practiceItem,
        };

        streamAssistantMessage(data.answer, meta);
      } else if (!requiresSupabaseAuth) {
        // Direct Gemini response for unconfigured preview environments.
        const response = await fetch("/api/gemini/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: effectivePrompt,
            ocrText: currentOcrRef || undefined,
            imageBase64: base64Data || undefined,
            imageMimeType: currentImgMime || undefined,
            tutorMode: activeMode === "socratic" || activeMode === "tutor",
            context: { subject, grade, textbookSeries, topicTitle: selectedLessonObj?.title },
          }),
        });
        const raw = await response.json();
        if (!response.ok) throw new Error(raw?.error || "Lỗi kết nối AI.");
        if (requestContextEpoch !== contextEpochRef.current) return;
        const meta: StructuredMessageMeta = {
          resolvedSources: raw.resolvedSources || [],
          relatedTopics: raw.relatedTopics || [],
          suggestedQuestion: raw.suggestedQuestion || null,
          mode: activeMode,
        };
        streamAssistantMessage(raw.answer || raw.text, meta);
      } else {
        throw new Error("Phiên Supabase chưa sẵn sàng. Vui lòng đăng nhập lại.");
      }
    } catch {
      if (requestContextEpoch !== contextEpochRef.current) return;
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          role: "assistant",
          content: "AI Tutor hiện chưa thể trả lời. Vui lòng thử lại.",
          timestamp: new Date(),
          retryAction: {
            kind: "chat",
            request: {
              prompt: effectivePrompt,
              mode: activeMode,
              sourceMode: activeSourceMode,
              intentOverride: activeIntentOverride,
              ocrText: currentOcrRef,
              imagePreview: currentImgPreview,
              imageMimeType: currentImgMime ?? undefined,
              difficulty: activeDifficulty,
            },
          },
        },
      ]);
      setIsAiResponding(false);
    }
  };

  const streamAssistantMessage = (fullText: string, meta: StructuredMessageMeta) => {
    const aiMessageId = Math.random().toString();
    setMessages((prev) => [
      ...prev,
      {
        id: aiMessageId,
        role: "assistant",
        content: "",
        timestamp: new Date(),
        meta,
        isStreaming: true,
      },
    ]);

    const words = fullText.split(/(\s+)/);
    let wordIdx = 0;
    let displayedText = "";

    if (streamIntervalRef.current) clearInterval(streamIntervalRef.current);

    streamIntervalRef.current = setInterval(() => {
      if (wordIdx < words.length) {
        displayedText += words[wordIdx];
        wordIdx++;
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMessageId ? { ...m, content: displayedText } : m))
        );
      } else {
        if (streamIntervalRef.current) {
          clearInterval(streamIntervalRef.current);
          streamIntervalRef.current = null;
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMessageId ? { ...m, isStreaming: false } : m))
        );
        setIsAiResponding(false);
      }
    }, 8);
  };

  const handleRequestHint = async (questionOverride?: string) => {
    const q =
      questionOverride ??
      (inputValue.trim() ||
        messages.filter((m) => m.role === "user").slice(-1)[0]?.content);
    if (!q || isRequestingHint) return;
    setIsRequestingHint(true);
    try {
      const res = await tutorApi.requestHint({
        question: q,
        subject,
        grade: grade ?? undefined,
        lessonId: selectedLessonId || null,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          role: "assistant",
          content: `**Gợi ý từng bước:**\n\n${res.hint}`,
          timestamp: new Date(),
          meta: {
            resolvedSources: res.resolvedSources,
            relatedTopics: [],
            suggestedQuestion: res.guidingQuestion,
            mode: "socratic",
          },
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          role: "assistant",
          content: "AI Tutor chưa thể tạo gợi ý lúc này. Vui lòng thử lại.",
          timestamp: new Date(),
          retryAction: { kind: "hint", question: q },
        },
      ]);
    } finally {
      setIsRequestingHint(false);
    }
  };

  const handleVerifyPractice = async (practiceId: string) => {
    const ans = (practiceAnswers[practiceId] || "").trim();
    if (!ans || practiceVerifying[practiceId]) return;
    setPracticeVerifying((prev) => ({ ...prev, [practiceId]: true }));
    try {
      const result = await tutorApi.verifyPracticeAnswer({ practiceId, answer: ans });
      setPracticeResults((prev) => ({ ...prev, [practiceId]: result }));
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          role: "assistant",
          content: "AI Tutor chưa thể kiểm tra đáp án lúc này. Vui lòng thử lại.",
          timestamp: new Date(),
          retryAction: { kind: "practice", practiceId },
        },
      ]);
    } finally {
      setPracticeVerifying((prev) => ({ ...prev, [practiceId]: false }));
    }
  };

  const handleFeedback = async (
    msgId: string,
    feedbackType: "helpful" | "unclear" | "too_hard" | "too_easy",
    citationsUsed?: ResolvedSourceCitation[]
  ) => {
    try {
      await tutorApi.submitFeedback({
        conversationId,
        topicId: selectedLessonId || null,
        feedbackType,
        citationsUsed,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, feedbackSent: feedbackType } : m))
      );
    } catch (err) {
      console.warn("Feedback error:", err);
    }
  };

  const handleChatImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedChatImageMime(file.type);
      const reader = new FileReader();
      reader.onloadend = () => setSelectedChatImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const resetChatHistory = () => {
    resetChatForContext(subject, grade);
    setConfirmResetChat(false);
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden text-[#30342F] dark:text-[#F1EFE6] transition-colors duration-200">
      {/* LEFT COLUMN: OCR & CONVERSATION HISTORY */}
      <section className="w-full lg:w-[38%] border-b lg:border-b-0 lg:border-r border-[#E7E5DB] dark:border-[#2B3730] flex flex-col overflow-y-auto h-[42vh] lg:h-full p-4 md:p-5 bg-[#F3F1E6] dark:bg-[#18201B] custom-scrollbar">
        <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
          <div className="flex items-center gap-1.5 bg-[#E7E5DB]/60 dark:bg-[#1E2721] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setLeftTab("ocr")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                leftTab === "ocr"
                  ? "bg-[#FCFCF9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] shadow-xs"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              Quét Đề (OCR)
            </button>
            <button
              type="button"
              onClick={() => {
                setLeftTab("history");
                refreshConversations();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                leftTab === "history"
                  ? "bg-[#FCFCF9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] shadow-xs"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Lịch sử ({conversations.length})
            </button>
          </div>

          <button
            type="button"
            onClick={resetChatHistory}
            className="px-2.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Phiên mới
          </button>
        </div>

        {leftTab === "history" ? (
          <div className="space-y-2 flex-1 overflow-y-auto custom-scrollbar">
            {loadingConversations ? (
              <div className="flex items-center justify-center py-8 text-xs text-[#858579] gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#087D60]" />
                Đang tải lịch sử hội thoại...
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-center space-y-2">
                <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có hội thoại nào được lưu
                </p>
                <p className="text-[11px] text-[#858579]">
                  Đăng nhập và đặt câu hỏi ở khung bên phải để lưu lịch sử học tập theo từng môn.
                </p>
              </div>
            ) : (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    conversationId === conv.id
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40"
                      : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/30"
                  }`}
                >
                  {editingConvId === conv.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={editingConvTitle}
                        onChange={(e) => setEditingConvTitle(e.target.value)}
                        className="flex-1 px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#141A16] border border-[#087D60] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameConversation(conv.id)}
                        className="p-1 rounded-lg bg-[#087D60] text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadConversation(conv.id)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] truncate">
                          {conv.title}
                        </p>
                        <p className="text-[11px] text-[#858579] mt-0.5">
                          {conv.subject_id} · {conv.grade ? `Lớp ${conv.grade}` : "Chưa chọn lớp"} · {conv.mode || "tutor"}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingConvId(conv.id);
                            setEditingConvTitle(conv.title);
                          }}
                          className="p-1 text-[#858579] hover:text-[#30342F] cursor-pointer"
                          title="Đổi tên"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(conv.id)}
                          className="p-1 text-[#858579] hover:text-[#9E382E] cursor-pointer"
                          title="Xóa hội thoại"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            {ocrError && (
              <div className="mb-3 px-3 py-2 rounded-xl bg-[#F9E8E6] border border-[#E8C5C0] text-xs text-[#9E382E] flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {ocrError}
                </span>
                <button onClick={() => setOcrError(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files?.[0]) handleFileChange(e.dataTransfer.files[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                isDragOver
                  ? "border-[#087D60] bg-[#E4EEE9]/60"
                  : "border-[#D7D4C7] dark:border-[#2B3730] hover:border-[#087D60]/60 bg-[#FCFCF9] dark:bg-[#1E2721]"
              }`}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => e.target.files && handleFileChange(e.target.files[0])}
                accept="image/*"
                className="hidden"
              />
              <div className="p-3 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] mb-2">
                <Upload className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-semibold">Kéo thả ảnh đề bài vào đây</h3>
              <p className="text-[11px] text-[#858579] mt-1">Hỗ trợ PNG, JPG, JPEG</p>
            </div>

            {imagePreview && (
              <div className="mt-4 space-y-3 flex-1 flex flex-col">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#858579] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#087D60]" /> Ảnh đã tải lên
                  </h4>
                  <button
                    onClick={clearOcr}
                    className="text-xs text-[#9E382E] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Xóa
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]">
                  {isProcessingOcr ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-[#087D60] text-xs font-medium">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{ocrStatus} ({ocrProgress}%)</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-[#087D60] flex items-center gap-1.5 font-medium">
                      <CheckCircle className="w-4 h-4" />
                      <span>{ocrStatus || "Hoàn tất quét OCR"}</span>
                    </div>
                  )}
                </div>

                {extractedText && (
                  <div className="flex-1 flex flex-col bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl p-3">
                    <div className="flex-1 overflow-y-auto max-h-[180px] text-xs leading-relaxed whitespace-pre-wrap custom-scrollbar">
                      {extractedText}
                    </div>
                    <button
                      onClick={askAiToSolve}
                      className="mt-3 flex items-center justify-center gap-1.5 px-3 py-2 bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium rounded-xl cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Đưa vào khung hỏi AI Tutor
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {!imagePreview && (
              <div className="mt-auto space-y-2.5 pt-4">
                <div className="p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] space-y-1.5">
                  <h4 className="text-[11px] font-semibold uppercase text-[#244B3B] dark:text-[#D5EBE1] tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#087D60]" /> Hybrid RAG & Chống bịa nguồn
                  </h4>
                  <p className="text-[11px] text-[#858579] leading-relaxed">
                    Mọi trích dẫn đều được xác thực từ kho học liệu đã duyệt của StudyHub trước khi hiển thị.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* RIGHT COLUMN: AI TUTOR WORKSPACE */}
      <section className="flex-1 flex flex-col h-[58vh] lg:h-full overflow-hidden bg-[#F5F3E8] dark:bg-[#141A16]">
        <header className="px-4 md:px-5 py-3 border-b border-[#E7E5DB] dark:border-[#2B3730] shrink-0 bg-[#FCFCF9] dark:bg-[#18201B] space-y-2.5">
          {/* Row 1: 4 Tutor Modes + Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.desc}
                  onClick={() => setTutorMode(m.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    tutorMode === m.id
                      ? "bg-[#087D60] text-white border-[#087D60]"
                      : "bg-[#F3F1E6] dark:bg-[#1E2721] text-[#30342F] dark:text-[#F1EFE6] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/50"
                  }`}
                >
                  {m.id === "tutor" && <GraduationCap className="w-3.5 h-3.5" />}
                  {m.id === "socratic" && <HelpCircle className="w-3.5 h-3.5" />}
                  {m.id === "explain" && <BookOpen className="w-3.5 h-3.5" />}
                  {m.id === "practice" && <CheckSquare className="w-3.5 h-3.5" />}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {tutorMode === "practice" && (
                <select
                  aria-label="Độ khó luyện tập"
                  value={practiceDifficulty}
                  onChange={(e) => setPracticeDifficulty(e.target.value as any)}
                  className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  <option value="easy">Dễ</option>
                  <option value="medium">Trung bình</option>
                  <option value="hard">Vận dụng cao</option>
                </select>
              )}

              {confirmResetChat ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    onClick={resetChatHistory}
                    className="px-2.5 py-1 rounded-lg bg-[#9E382E] text-white font-medium cursor-pointer"
                  >
                    Xác nhận
                  </button>
                  <button
                    onClick={() => setConfirmResetChat(false)}
                    className="px-2 py-1 rounded-lg bg-[#F3F1E6] text-[#858579] cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmResetChat(true)}
                  className="text-xs text-[#858579] hover:text-[#30342F] px-2.5 py-1 hover:bg-[#F3F1E6] rounded-lg cursor-pointer"
                >
                  Làm mới
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Curriculum + Lesson + Source Mode */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7E5DB]/80 dark:border-[#2B3730]/80 text-xs">
            <select
              aria-label="Môn học"
              value={subject}
              onChange={(e) => {
                const nextSubject = e.target.value;
                resetChatForContext(nextSubject, grade);
                setSubject(nextSubject);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
            >
              <option value="">Tự nhận diện môn</option>
              {subject && !SUBJECT_OPTIONS.includes(subject) && (
                <option value={subject}>{subject}</option>
              )}
              {SUBJECT_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              aria-label="Khối lớp"
              value={grade ?? ""}
              onChange={(e) => {
                const nextGrade = e.target.value ? Number(e.target.value) : null;
                resetChatForContext(subject, nextGrade);
                setGrade(nextGrade);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
            >
              <option value="">Chưa chọn lớp</option>
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  Lớp {g} ({getGradeScopeBadge(g)})
                </option>
              ))}
            </select>

            {lessons.length > 0 && (
              <select
                aria-label="Bài học"
                value={selectedLessonId}
                onChange={(e) => {
                  resetChatForContext(subject, grade);
                  setSelectedLessonId(e.target.value);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] max-w-[200px]"
              >
                <option value="">-- Tất cả bài học --</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} — {l.title}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Nguồn kiến thức"
              value={sourceMode}
              onChange={(e) => setSourceMode(e.target.value as SourceMode)}
              className="px-2.5 py-1 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 text-[#244B3B] dark:text-[#D5EBE1] font-medium ml-auto"
            >
              {SOURCE_MODE_OPTIONS.map((sm) => (
                <option key={sm.id} value={sm.id}>
                  Nguồn: {sm.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 custom-scrollbar">
          {isBlockedByAuth && (
            <AuthStateNotice
              compact
              onOpenAuth={onOpenAuth}
              requireSupabaseInDemo={requiresSupabaseAuth}
              title="Đăng nhập để sử dụng StudyHub AI Tutor"
              unauthenticatedMessage="Trợ lý AI Tutor sử dụng học liệu chuẩn hóa theo chương trình GDPT 2018 và lưu lịch sử hội thoại theo tài khoản Supabase của bạn."
            />
          )}
          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const practice = msg.meta?.practiceItem;
              const practiceResult = practice ? practiceResults[practice.practiceId] : null;
              const retryAction = msg.retryAction;

              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {msg.role === "assistant" && (
                    <div className="w-8 h-8 rounded-xl bg-[#087D60] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-white" />
                    </div>
                  )}

                  <div className="max-w-[90%] md:max-w-[80%] space-y-1.5">
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-[#087D60] text-white rounded-tr-none"
                          : "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#30342F] dark:text-[#F1EFE6] border border-[#E7E5DB] dark:border-[#2B3730] rounded-tl-none select-text"
                      }`}
                    >
                      {msg.imagePreview && (
                        <div className="mb-2 max-w-[200px] rounded-xl overflow-hidden">
                          <img src={msg.imagePreview} alt="Đính kèm" className="max-h-40 w-auto object-cover" />
                        </div>
                      )}

                      {msg.role === "assistant" &&
                        msg.meta?.socraticStep &&
                        !msg.isStreaming && (
                          <div className="mb-3">
                            <EditorialBadge tone="sage">
                              Socratic Bước {msg.meta.socraticStep.currentStep}/{msg.meta.socraticStep.maxSteps}
                            </EditorialBadge>
                          </div>
                        )}

                      {msg.role === "assistant" ? (
                        <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:font-serif prose-headings:text-[#244B3B] dark:prose-headings:text-[#D5EBE1]">
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )}

                      {msg.role === "assistant" && retryAction && !msg.isStreaming && (
                        <button
                          type="button"
                          disabled={isAiResponding || isRequestingHint}
                          onClick={() => {
                            if (retryAction.kind === "chat") {
                              void handleSendMessage(undefined, undefined, undefined, retryAction.request);
                            } else if (retryAction.kind === "hint") {
                              void handleRequestHint(retryAction.question);
                            } else if (retryAction.kind === "practice") {
                              void handleVerifyPractice(retryAction.practiceId);
                            }
                          }}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#087D60]/30 px-2.5 py-1.5 text-xs font-medium text-[#087D60] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Thử lại
                        </button>
                      )}

                      {/* Structured Explanation Formula/Unit Quick Summary */}
                      {msg.role === "assistant" &&
                        !msg.isStreaming &&
                        msg.meta?.explanationBlocks?.formula && (
                          <div className="mt-3 p-3 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-xs space-y-1">
                            <div className="font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                              Tóm tắt Công thức / Quy tắc trọng tâm
                            </div>
                            <div className="font-mono text-[#087D60] dark:text-[#55C7A6]">
                              {msg.meta.explanationBlocks.formula}
                            </div>
                            {msg.meta.explanationBlocks.unit && (
                              <div className="text-[#858579]">Đơn vị / Điều kiện: {msg.meta.explanationBlocks.unit}</div>
                            )}
                          </div>
                        )}

                      {/* Interactive Practice Question Card */}
                      {msg.role === "assistant" && !msg.isStreaming && practice && (
                        <div className="mt-3 p-3.5 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#087D60]/30 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#087D60]">
                              Bài tập thực hành ({practice.difficulty})
                            </span>
                            {practice.hint && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPracticeShowHint((prev) => ({
                                    ...prev,
                                    [practice.practiceId]: !prev[practice.practiceId],
                                  }))
                                }
                                className="text-xs text-[#087D60] hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <Lightbulb className="w-3.5 h-3.5" />
                                {practiceShowHint[practice.practiceId] ? "Ẩn gợi ý" : "Xem gợi ý"}
                              </button>
                            )}
                          </div>

                          <p className="text-sm font-medium text-[#30342F] dark:text-[#F1EFE6]">
                            {practice.questionText}
                          </p>

                          {practiceShowHint[practice.practiceId] && practice.hint && (
                            <div className="p-2.5 rounded-lg bg-[#F6EEDF] dark:bg-[#2B2418] text-xs text-[#7A5418] dark:text-[#E9C98E]">
                              <strong>Gợi ý:</strong> {practice.hint}
                            </div>
                          )}

                          {practice.options && practice.options.length > 0 ? (
                            <div className="space-y-1.5">
                              {practice.options.map((opt) => (
                                <label
                                  key={opt.id}
                                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                                    practiceAnswers[practice.practiceId] === opt.id
                                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]"
                                      : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730]"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`practice-${practice.practiceId}`}
                                    value={opt.id}
                                    disabled={Boolean(practiceResult)}
                                    checked={practiceAnswers[practice.practiceId] === opt.id}
                                    onChange={() =>
                                      setPracticeAnswers((prev) => ({
                                        ...prev,
                                        [practice.practiceId]: opt.id,
                                      }))
                                    }
                                    className="accent-[#087D60]"
                                  />
                                  <span className="font-semibold">{opt.label}.</span>
                                  <span>{opt.text}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <input
                              type="text"
                              disabled={Boolean(practiceResult)}
                              value={practiceAnswers[practice.practiceId] || ""}
                              onChange={(e) =>
                                setPracticeAnswers((prev) => ({
                                  ...prev,
                                  [practice.practiceId]: e.target.value,
                                }))
                              }
                              placeholder="Nhập câu trả lời của bạn..."
                              className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                            />
                          )}

                          {!practiceResult ? (
                            <button
                              type="button"
                              disabled={
                                !practiceAnswers[practice.practiceId] ||
                                practiceVerifying[practice.practiceId]
                              }
                              onClick={() => handleVerifyPractice(practice.practiceId)}
                              className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium cursor-pointer flex items-center gap-1.5"
                            >
                              {practiceVerifying[practice.practiceId] && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              Kiểm tra đáp án
                            </button>
                          ) : (
                            <div
                              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                                practiceResult.isCorrect
                                  ? "bg-[#E4EEE9] border-[#087D60]/40 text-[#244B3B]"
                                  : "bg-[#F9E8E6] border-[#E8C5C0] text-[#9E382E]"
                              }`}
                            >
                              <div className="font-semibold">
                                {practiceResult.isCorrect
                                  ? "Chính xác!"
                                  : `Chưa đúng. Đáp án chuẩn: ${practiceResult.correctAnswer}`}
                              </div>
                              <div className="text-[#30342F] dark:text-[#F1EFE6]">
                                {practiceResult.explanation}
                              </div>
                              <div className="text-[11px] opacity-80 italic">{practiceResult.note}</div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Verified Citation Block */}
                      {msg.role === "assistant" &&
                        msg.meta &&
                        !msg.isStreaming &&
                        msg.meta.resolvedSources.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-1.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#087D60]" />
                              Nguồn tài liệu đã xác minh ({msg.meta.resolvedSources.length})
                            </div>
                            {msg.meta.resolvedSources.map((src) => (
                              <div
                                key={src.chunkId}
                                className="px-3 py-2 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                              >
                                <div className="font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                                  {src.title}
                                </div>
                                <div className="text-[11px] text-[#858579]">
                                  {src.curriculumTitle}
                                  {src.sourceReference ? ` · ${src.sourceReference}` : ""}
                                </div>
                                <div className="text-[11px] mt-0.5">{src.reason}</div>
                              </div>
                            ))}
                          </div>
                        )}

                      {/* Guiding Question */}
                      {msg.role === "assistant" &&
                        msg.meta &&
                        !msg.isStreaming &&
                        msg.meta.suggestedQuestion && (
                          <div className="mt-3 p-3 rounded-xl bg-[#E4EEE9]/65 dark:bg-[#23382E]/70 border border-[#087D60]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                              <span className="font-semibold block text-[10px] uppercase tracking-wider text-[#087D60]">
                                {msg.meta.mode === "socratic" ? "Câu hỏi gợi mở tiếp theo" : "Gợi ý đào sâu"}
                              </span>
                              <span>{msg.meta.suggestedQuestion}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInputValue(msg.meta?.suggestedQuestion || "")}
                              className="shrink-0 px-3 py-1.5 rounded-lg bg-[#087D60] text-white text-xs font-medium cursor-pointer"
                            >
                              Trả lời gợi ý
                            </button>
                          </div>
                        )}

                      {/* Learning Feedback Buttons */}
                      {msg.role === "assistant" && msg.id !== "welcome" && !msg.isStreaming && (
                        <div className="mt-2.5 pt-2 border-t border-[#E7E5DB]/60 dark:border-[#2B3730]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858579]">
                          <span>Phản hồi câu trả lời:</span>
                          {msg.feedbackSent ? (
                            <span className="text-[#087D60] font-medium">
                              Đã ghi nhận phản hồi ({msg.feedbackSent})
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(msg.id, "helpful", msg.meta?.resolvedSources)
                                }
                                className="px-2 py-1 rounded-lg hover:bg-[#E4EEE9] hover:text-[#244B3B] flex items-center gap-1 cursor-pointer"
                              >
                                <ThumbsUp className="w-3 h-3" /> Hữu ích
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(msg.id, "unclear", msg.meta?.resolvedSources)
                                }
                                className="px-2 py-1 rounded-lg hover:bg-[#F9E8E6] hover:text-[#9E382E] flex items-center gap-1 cursor-pointer"
                              >
                                <ThumbsDown className="w-3 h-3" /> Chưa rõ
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(msg.id, "too_hard", msg.meta?.resolvedSources)
                                }
                                className="px-2 py-1 rounded-lg hover:bg-[#F6EEDF] hover:text-[#7A5418] cursor-pointer"
                              >
                                Quá khó
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}

            {isAiResponding && (
              <div className="flex gap-3 justify-start">
                <div className="w-8 h-8 rounded-xl bg-[#087D60] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl px-4 py-3 text-xs flex items-center gap-2 text-[#858579]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#087D60]" />
                  <span>
                    StudyHub AI Tutor đang tổng hợp ngữ cảnh & học liệu ({subject} {grade ? `Lớp ${grade}` : "chưa chọn lớp"})...
                  </span>
                </div>
              </div>
            )}
          </AnimatePresence>
          <div ref={chatEndRef} />
        </div>

        {/* Input Footer */}
        <footer className="p-3.5 md:p-4 border-t border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#18201B] shrink-0 space-y-2.5">
          {/* Quick Premium / Hybrid AI Tools */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isAiResponding}
                onClick={() => {
                  if (isDemoMode && !isFeatureEnabledForTier(activeTier, "document_summarizer")) {
                    setTierUpsellNotice(
                      `Gói ${activeTier} chưa bao gồm Tóm tắt tài liệu AI. Nâng cấp StudyHub Plus để mở khóa.`
                    );
                    return;
                  }
                  const lessonTitle =
                    lessons.find((l) => l.id === selectedLessonId)?.title || subject;
                  const sourceText =
                    inputValue.trim() ||
                    extractedText.trim() ||
                    `Tóm tắt trọng tâm bài học ${lessonTitle} (${subject}${grade ? ` Lớp ${grade}` : ""})`;
                  void handleSendMessage(undefined, sourceText, "summarize");
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-[11px] font-medium text-[#244B3B] dark:text-[#D5EBE1] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5 text-[#087D60]" />
                <span>Tóm tắt tài liệu</span>
                {isDemoMode && !isFeatureEnabledForTier(activeTier, "document_summarizer") && (
                  <Crown className="w-3 h-3 text-[#B47B2B]" />
                )}
              </button>

              <button
                type="button"
                disabled={isAiResponding}
                onClick={() => {
                  if (isDemoMode && !isFeatureEnabledForTier(activeTier, "quiz_generator")) {
                    setTierUpsellNotice(
                      `Gói ${activeTier} chưa bao gồm Tạo bộ câu hỏi luyện tập AI. Nâng cấp StudyHub Plus để mở khóa.`
                    );
                    return;
                  }
                  const lessonTitle =
                    lessons.find((l) => l.id === selectedLessonId)?.title || subject;
                  const promptText =
                    inputValue.trim() ||
                    `Tạo bộ câu hỏi trắc nghiệm ôn tập về ${lessonTitle} (${subject}${grade ? ` Lớp ${grade}` : ""})`;
                  void handleSendMessage(undefined, promptText, "generate_quiz");
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-[11px] font-medium text-[#244B3B] dark:text-[#D5EBE1] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckSquare className="w-3.5 h-3.5 text-[#087D60]" />
                <span>Tạo bộ câu hỏi luyện tập</span>
                {isDemoMode && !isFeatureEnabledForTier(activeTier, "quiz_generator") && (
                  <Crown className="w-3 h-3 text-[#B47B2B]" />
                )}
              </button>
            </div>

            {isDemoMode && (
              <span className="text-[11px] text-[#858579]">
                Gói hiện tại: <strong className="text-[#244B3B] dark:text-[#D5EBE1]">{activeTier}</strong>
              </span>
            )}
          </div>

          {tierUpsellNotice && (
            <div className="px-3 py-2 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] text-xs text-[#7A5418] dark:text-[#E9C98E] flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 shrink-0" />
                {tierUpsellNotice}
              </span>
              <div className="flex items-center gap-2">
                {onNavigatePricing && (
                  <button
                    type="button"
                    onClick={onNavigatePricing}
                    className="px-2.5 py-1 rounded-lg bg-[#087D60] text-white text-[11px] font-medium cursor-pointer"
                  >
                    Xem gói học
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTierUpsellNotice(null)}
                  className="text-[11px] underline cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          <form onSubmit={(e) => handleSendMessage(e)} className="space-y-2.5">
            {selectedChatImage && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F3F1E6] border border-[#E7E5DB] w-fit text-xs">
                <span>Đã đính kèm ảnh</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChatImage(null);
                    setSelectedChatImageMime(null);
                  }}
                  className="text-[#9E382E] font-semibold cursor-pointer"
                >
                  Xóa
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRequestHint()}
                disabled={isRequestingHint || isAiResponding}
                className="px-3 py-2.5 rounded-xl bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                title="Xin 1 gợi ý ngắn không lộ đáp án"
              >
                {isRequestingHint ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lightbulb className="w-3.5 h-3.5 text-[#087D60]" />
                )}
                <span className="hidden sm:inline">Xin gợi ý</span>
              </button>

              <div className="relative flex-1 flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    const input = document.createElement("input");
                    input.type = "file";
                    input.accept = "image/*";
                    input.onchange = (ev: any) => handleChatImageUpload(ev);
                    input.click();
                  }}
                  className="absolute left-3 text-[#858579] hover:text-[#087D60] cursor-pointer p-1"
                  title="Đính kèm ảnh bài tập"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                <textarea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={
                    tutorMode === "practice"
                      ? "Nhập chủ đề muốn luyện tập hoặc nhấn Gửi để tạo bài tập..."
                      : tutorMode === "socratic"
                        ? "Nhập câu hỏi hoặc câu trả lời của bạn để Gia sư Socratic dẫn dắt..."
                        : "Nhập câu hỏi học tập..."
                  }
                  className="w-full pl-10 pr-12 py-2.5 bg-[#F3F1E6] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl text-sm focus:outline-none focus:border-[#087D60] resize-none min-h-[44px] max-h-24"
                />

                <button
                  type="submit"
                  disabled={
                    isAiResponding ||
                    (!inputValue.trim() && !selectedChatImage && tutorMode !== "practice")
                  }
                  className="absolute right-2 p-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-40 text-white cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        </footer>
      </section>
    </div>
  );
}
