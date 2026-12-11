"use client";

import React, { useState, useEffect, useRef } from "react";
import { useTheme } from "../../../components/ThemeProvider";
import { useAuth } from "../../../contexts/AuthContext";
import {
  Square,
  Circle as CircleIcon,
  Minus,
  ArrowUpRight,
  Edit2,
  Eraser,
  Type,
  Trash2,
  Download,
  Users,
  Share2,
  ZoomIn,
  ZoomOut,
  Move,
  Check,
  Sparkles,
  Undo2,
  Palette,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import * as Y from "yjs";
import { WebrtcProvider } from "y-webrtc";

interface CanvasElement {
  id: string;
  type: "pencil" | "rect" | "circle" | "line" | "arrow" | "text";
  points?: number[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color: string;
  thickness: number;
  text?: string;
  createdAt: number;
}

interface PeerUser {
  clientId: number;
  name: string;
  color: string;
  cursor?: { x: number; y: number } | null;
}

const USER_COLORS = [
  "#087D60",
  "#244B3B",
  "#B47B2B",
  "#9E382E",
  "#17A17D",
  "#3b82f6",
  "#d97706",
  "#0f766e",
];

const DRAW_COLORS = [
  { name: "Mực than", hex: "#30342F" },
  { name: "Trắng kem", hex: "#FCFCF9" },
  { name: "Xanh rừng", hex: "#087D60" },
  { name: "Thông đậm", hex: "#244B3B" },
  { name: "Đất nung", hex: "#9E382E" },
  { name: "Hổ phách", hex: "#B47B2B" },
  { name: "Xanh lam", hex: "#2563eb" },
  { name: "Xanh ngọc", hex: "#0d9488" },
  { name: "Vàng nghệ", hex: "#d97706" },
  { name: "Cam đất", hex: "#ea580c" },
];

export default function WhiteboardPage() {
  const { theme } = useTheme();
  const { profile: authProfile, sessionEpoch } = useAuth();

  const [roomId, setRoomId] = useState("phong-tu-hoc-chung");
  const [isJoined, setIsJoined] = useState(false);
  const [joinedRoomId, setJoinedRoomId] = useState("");
  const [userName, setUserName] = useState(
    () => authProfile?.full_name || "Học viên StudyHub"
  );
  const [userColor] = useState(() => USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)]);

  const [peers, setPeers] = useState<PeerUser[]>([]);
  const [linkCopied, setLinkCopied] = useState(false);

  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [tool, setTool] = useState<
    "pencil" | "rect" | "circle" | "line" | "arrow" | "text" | "eraser" | "pan"
  >("pencil");
  const [currentColor, setCurrentColor] = useState("#087D60");
  const [thickness, setThickness] = useState(3);

  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });

  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPoints, setCurrentPoints] = useState<number[]>([]);
  const [startCoords, setStartCoords] = useState({ x: 0, y: 0 });
  const [draftElement, setDraftElement] = useState<CanvasElement | null>(null);

  const [typingText, setTypingText] = useState("");
  const [textPosition, setTextPosition] = useState<{ x: number; y: number } | null>(null);

  const [undoStack, setUndoStack] = useState<CanvasElement[][]>([]);
  const [_redoStack, setRedoStack] = useState<CanvasElement[][]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);

  const ydocRef = useRef<Y.Doc | null>(null);
  const yelementsRef = useRef<Y.Array<CanvasElement> | null>(null);
  const providerRef = useRef<WebrtcProvider | null>(null);

  const [syncStatus, setSyncStatus] = useState<"disconnected" | "connecting" | "connected">(
    "disconnected"
  );

  const handleJoinRoom = () => {
    const cleanedRoomId = roomId.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "") || "mac-dinh";
    setJoinedRoomId(cleanedRoomId);
    setIsJoined(true);
  };

  const handleLeaveRoom = () => {
    cleanupYjs();
    setIsJoined(false);
    setElements([]);
    setPeers([]);
    setSyncStatus("disconnected");
  };

  useEffect(() => {
    if (!isJoined || !joinedRoomId) return;

    const doc = new Y.Doc();
    ydocRef.current = doc;

    const yelements = doc.getArray<CanvasElement>("elements");
    yelementsRef.current = yelements;

    const webrtcRoomName = `ai-study-hub-whiteboard-v1-${joinedRoomId}`;
    setSyncStatus("connecting");

    const provider = new WebrtcProvider(webrtcRoomName, doc, {
      signaling: ["wss://signaling.yjs.dev", "wss://signaling.hover.cloud"],
    });
    providerRef.current = provider;

    const awareness = provider.awareness;
    awareness.setLocalStateField("user", {
      name: userName,
      color: userColor,
      cursor: null,
    });

    provider.on("status", (event: any) => {
      if (event.connected) {
        setSyncStatus("connected");
      } else {
        setSyncStatus("connecting");
      }
    });

    yelements.observe(() => {
      setElements(yelements.toArray());
    });

    setElements(yelements.toArray());

    awareness.on("change", () => {
      const states = Array.from(awareness.getStates().entries());
      const activePeers: PeerUser[] = [];

      states.forEach(([clientId, state]: [number, any]) => {
        if (clientId !== doc.clientID && state.user) {
          activePeers.push({
            clientId,
            name: state.user.name || "Học viên",
            color: state.user.color || "#087D60",
            cursor: state.user.cursor,
          });
        }
      });
      setPeers(activePeers);
    });

    return () => {
      cleanupYjs();
    };
  }, [isJoined, joinedRoomId]);

  useEffect(() => {
    if (authProfile?.full_name) {
      setUserName(authProfile.full_name);
    }
  }, [authProfile?.full_name]);

  useEffect(() => {
    if (isJoined) {
      cleanupYjs();
      setIsJoined(false);
      setElements([]);
      setPeers([]);
      setSyncStatus("disconnected");
    }
  }, [sessionEpoch]);

  const cleanupYjs = () => {
    if (providerRef.current) {
      providerRef.current.destroy();
      providerRef.current = null;
    }
    if (ydocRef.current) {
      ydocRef.current.destroy();
      ydocRef.current = null;
    }
    yelementsRef.current = null;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(panOffset.x, panOffset.y);
    ctx.scale(zoom, zoom);

    drawGrid(ctx, canvas.width, canvas.height);

    elements.forEach((elem) => {
      drawSingleElement(ctx, elem);
    });

    if (draftElement) {
      drawSingleElement(ctx, draftElement);
    }

    peers.forEach((peer) => {
      if (peer.cursor) {
        drawPeerCursor(ctx, peer);
      }
    });

    ctx.restore();
  }, [elements, draftElement, zoom, panOffset, peers, theme]);

  useEffect(() => {
    let animationFrameId: number;

    const handleResize = () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }

      animationFrameId = requestAnimationFrame(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        if (canvas.width !== container.clientWidth || canvas.height !== container.clientHeight) {
          canvas.width = container.clientWidth;
          canvas.height = container.clientHeight;
        }
      });
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [isJoined]);

  useEffect(() => {
    if (textPosition && textInputRef.current) {
      textInputRef.current.focus();
    }
  }, [textPosition]);

  const drawGrid = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    ctx.strokeStyle = theme === "light" ? "#E7E5DB" : "#253129";
    ctx.lineWidth = 0.6;

    const gridSize = 40;
    const startX = -panOffset.x / zoom;
    const startY = -panOffset.y / zoom;
    const endX = startX + width / zoom;
    const endY = startY + height / zoom;

    const firstX = Math.floor(startX / gridSize) * gridSize;
    for (let x = firstX; x < endX; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
      ctx.stroke();
    }

    const firstY = Math.floor(startY / gridSize) * gridSize;
    for (let y = firstY; y < endY; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
      ctx.stroke();
    }
  };

  const drawSingleElement = (ctx: CanvasRenderingContext2D, elem: CanvasElement) => {
    ctx.strokeStyle = elem.color;
    ctx.fillStyle = elem.color;
    ctx.lineWidth = elem.thickness;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    switch (elem.type) {
      case "pencil":
        if (!elem.points || elem.points.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(elem.points[0], elem.points[1]);
        for (let i = 2; i < elem.points.length; i += 2) {
          ctx.lineTo(elem.points[i], elem.points[i + 1]);
        }
        ctx.stroke();
        break;

      case "rect":
        if (
          elem.x === undefined ||
          elem.y === undefined ||
          elem.width === undefined ||
          elem.height === undefined
        )
          return;
        ctx.beginPath();
        ctx.rect(elem.x, elem.y, elem.width, elem.height);
        ctx.stroke();
        ctx.fillStyle = `${elem.color}15`;
        ctx.fill();
        break;

      case "circle":
        if (
          elem.x === undefined ||
          elem.y === undefined ||
          elem.width === undefined ||
          elem.height === undefined
        )
          return;
        ctx.beginPath();
        const r = Math.sqrt(elem.width * elem.width + elem.height * elem.height) / 2;
        const cx = elem.x + elem.width / 2;
        const cy = elem.y + elem.height / 2;
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = `${elem.color}15`;
        ctx.fill();
        break;

      case "line":
        if (
          elem.x === undefined ||
          elem.y === undefined ||
          elem.width === undefined ||
          elem.height === undefined
        )
          return;
        ctx.beginPath();
        ctx.moveTo(elem.x, elem.y);
        ctx.lineTo(elem.x + elem.width, elem.y + elem.height);
        ctx.stroke();
        break;

      case "arrow":
        if (
          elem.x === undefined ||
          elem.y === undefined ||
          elem.width === undefined ||
          elem.height === undefined
        )
          return;
        const x1 = elem.x;
        const y1 = elem.y;
        const x2 = elem.x + elem.width;
        const y2 = elem.y + elem.height;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLength = Math.max(12, elem.thickness * 3);

        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLength * Math.cos(angle - Math.PI / 6),
          y2 - headLength * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          x2 - headLength * Math.cos(angle + Math.PI / 6),
          y2 - headLength * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
        break;

      case "text":
        if (elem.x === undefined || elem.y === undefined || !elem.text) return;
        ctx.font = `600 ${Math.max(13, elem.thickness * 5)}px "DM Sans", sans-serif`;
        ctx.textBaseline = "top";
        ctx.fillStyle = elem.color;

        const textLines = elem.text.split("\n");
        const lineHeight = Math.max(18, elem.thickness * 6);

        textLines.forEach((line, idx) => {
          ctx.fillText(line, elem.x!, elem.y! + idx * lineHeight);
        });
        break;
    }
  };

  const drawPeerCursor = (ctx: CanvasRenderingContext2D, peer: PeerUser) => {
    if (!peer.cursor) return;
    const { x, y } = peer.cursor;

    ctx.fillStyle = peer.color;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y + 15);
    ctx.lineTo(x + 4, y + 13);
    ctx.lineTo(x, y + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = '500 11px "DM Sans", sans-serif';
    const textWidth = ctx.measureText(peer.name).width;

    ctx.fillStyle = peer.color;
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 20, textWidth + 12, 18, 4);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(peer.name, x + 14, y + 24);
  };

  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    return {
      x: (screenX - panOffset.x) / zoom,
      y: (screenY - panOffset.y) / zoom,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool === "text") {
      const coords = getCanvasCoords(e);
      setTextPosition(coords);
      setTypingText("");
      return;
    }

    if (tool === "pan" || e.button === 1 || (tool === "pencil" && e.shiftKey)) {
      setIsPanning(true);
      setStartPan({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      return;
    }

    setIsDrawing(true);
    const coords = getCanvasCoords(e);
    setStartCoords(coords);

    if (tool === "pencil") {
      setCurrentPoints([coords.x, coords.y]);
      setDraftElement({
        id: "draft",
        type: "pencil",
        points: [coords.x, coords.y],
        color: currentColor,
        thickness,
        createdAt: Date.now(),
      });
    } else if (tool === "eraser") {
      eraseElementAt(coords.x, coords.y);
    } else {
      setDraftElement({
        id: "draft",
        type: tool as any,
        x: coords.x,
        y: coords.y,
        width: 0,
        height: 0,
        color: currentColor,
        thickness,
        createdAt: Date.now(),
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const coords = getCanvasCoords(e);

    if (providerRef.current && isJoined) {
      providerRef.current.awareness.setLocalStateField("user", {
        name: userName,
        color: userColor,
        cursor: coords,
      });
    }

    if (isPanning) {
      setPanOffset({
        x: e.clientX - startPan.x,
        y: e.clientY - startPan.y,
      });
      return;
    }

    if (!isDrawing) return;

    if (tool === "pencil") {
      const newPoints = [...currentPoints, coords.x, coords.y];
      setCurrentPoints(newPoints);
      setDraftElement((prev) => (prev ? { ...prev, points: newPoints } : null));
    } else if (tool === "eraser") {
      eraseElementAt(coords.x, coords.y);
    } else {
      setDraftElement((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          width: coords.x - startCoords.x,
          height: coords.y - startCoords.y,
        };
      });
    }
  };

  const handleMouseUp = () => {
    if (providerRef.current && isJoined) {
      providerRef.current.awareness.setLocalStateField("user", {
        name: userName,
        color: userColor,
        cursor: null,
      });
    }

    if (isPanning) {
      setIsPanning(false);
      return;
    }

    if (!isDrawing) return;
    setIsDrawing(false);

    if (draftElement && tool !== "eraser") {
      let isValid = true;
      if (draftElement.type === "pencil" && (!draftElement.points || draftElement.points.length < 4)) {
        isValid = false;
      } else if (
        draftElement.type !== "pencil" &&
        draftElement.type !== "text" &&
        Math.abs(draftElement.width || 0) < 3 &&
        Math.abs(draftElement.height || 0) < 3
      ) {
        isValid = false;
      }

      if (isValid) {
        const finalElement: CanvasElement = {
          ...draftElement,
          id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9),
          createdAt: Date.now(),
        };

        if (yelementsRef.current && isJoined) {
          yelementsRef.current.push([finalElement]);
        } else {
          const newElements = [...elements, finalElement];
          setElements(newElements);
          setUndoStack((prev) => [...prev, elements]);
          setRedoStack([]);
        }
      }
    }

    setDraftElement(null);
    setCurrentPoints([]);
  };

  const handleMouseLeave = () => {
    if (isPanning) setIsPanning(false);
    if (isDrawing) handleMouseUp();

    if (providerRef.current && isJoined) {
      providerRef.current.awareness.setLocalStateField("user", {
        name: userName,
        color: userColor,
        cursor: null,
      });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const zoomFactor = e.deltaY < 0 ? 1.05 : 0.95;
    setZoom((prev) => Math.min(3, Math.max(0.4, prev * zoomFactor)));
  };

  const eraseElementAt = (x: number, y: number) => {
    const clickTolerance = 15;

    const hitIndex = elements.findIndex((elem) => {
      switch (elem.type) {
        case "rect":
          if (
            elem.x === undefined ||
            elem.y === undefined ||
            elem.width === undefined ||
            elem.height === undefined
          )
            return false;
          const minX = Math.min(elem.x, elem.x + elem.width);
          const maxX = Math.max(elem.x, elem.x + elem.width);
          const minY = Math.min(elem.y, elem.y + elem.height);
          const maxY = Math.max(elem.y, elem.y + elem.height);
          return (
            x >= minX - clickTolerance &&
            x <= maxX + clickTolerance &&
            y >= minY - clickTolerance &&
            y <= maxY + clickTolerance
          );

        case "circle":
          if (
            elem.x === undefined ||
            elem.y === undefined ||
            elem.width === undefined ||
            elem.height === undefined
          )
            return false;
          const cx = elem.x + elem.width / 2;
          const cy = elem.y + elem.height / 2;
          const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
          const r = Math.sqrt(elem.width ** 2 + elem.height ** 2) / 2;
          return Math.abs(dist - r) < clickTolerance || dist < r;

        case "pencil":
          if (!elem.points) return false;
          for (let i = 0; i < elem.points.length; i += 2) {
            const px = elem.points[i];
            const py = elem.points[i + 1];
            if (Math.sqrt((x - px) ** 2 + (y - py) ** 2) < clickTolerance) {
              return true;
            }
          }
          return false;

        default:
          if (elem.x === undefined || elem.y === undefined) return false;
          return Math.sqrt((x - elem.x) ** 2 + (y - elem.y) ** 2) < clickTolerance * 2;
      }
    });

    if (hitIndex !== -1) {
      if (yelementsRef.current && isJoined) {
        yelementsRef.current.delete(hitIndex, 1);
      } else {
        const copy = [...elements];
        copy.splice(hitIndex, 1);
        setUndoStack((prev) => [...prev, elements]);
        setElements(copy);
      }
    }
  };

  const handleTextSubmit = () => {
    if (!typingText.trim() || !textPosition) {
      setTextPosition(null);
      return;
    }

    const newTextElement: CanvasElement = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9),
      type: "text",
      x: textPosition.x,
      y: textPosition.y,
      text: typingText,
      color: currentColor,
      thickness,
      createdAt: Date.now(),
    };

    if (yelementsRef.current && isJoined) {
      yelementsRef.current.push([newTextElement]);
    } else {
      setUndoStack((prev) => [...prev, elements]);
      setElements((prev) => [...prev, newTextElement]);
    }

    setTextPosition(null);
    setTypingText("");
  };

  const handleZoom = (factor: number) => {
    if (factor === 1) {
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
    } else {
      setZoom((prev) => Math.min(3, Math.max(0.4, prev * factor)));
    }
  };

  const handleUndo = () => {
    if (yelementsRef.current && isJoined) {
      if (elements.length > 0) {
        yelementsRef.current.delete(elements.length - 1, 1);
      }
    } else {
      if (undoStack.length === 0) return;
      const previousState = undoStack[undoStack.length - 1];
      setRedoStack((prev) => [...prev, elements]);
      setElements(previousState);
      setUndoStack((prev) => prev.slice(0, -1));
    }
  };

  const executeClearAll = () => {
    if (yelementsRef.current && isJoined) {
      yelementsRef.current.delete(0, yelementsRef.current.length);
    } else {
      setUndoStack((prev) => [...prev, elements]);
      setElements([]);
    }
    setConfirmClear(false);
  };

  const handleExportPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;

    const exportCtx = exportCanvas.getContext("2d");
    if (!exportCtx) return;

    exportCtx.fillStyle = theme === "light" ? "#FCFCF9" : "#141A16";
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    exportCtx.save();
    exportCtx.translate(panOffset.x, panOffset.y);
    exportCtx.scale(zoom, zoom);

    elements.forEach((elem) => {
      drawSingleElement(exportCtx, elem);
    });

    exportCtx.restore();

    const url = exportCanvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `studyhub-whiteboard-${joinedRoomId || "phong-tu-hoc"}.png`;
    link.href = url;
    link.click();
  };

  const copyRoomLink = () => {
    const dummyUrl = `${window.location.origin}/whiteboard?roomId=${joinedRoomId}`;
    navigator.clipboard.writeText(dummyUrl).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-73px)] overflow-hidden bg-[#F5F3E8] dark:bg-[#141A16] text-[#30342F] dark:text-[#F1EFE6] select-none transition-colors duration-200">
      {/* ROOM CONFIGURATION / WELCOME SCREEN */}
      <AnimatePresence>
        {!isJoined && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex items-center justify-center p-6 z-30"
          >
            <div className="max-w-md w-full p-7 rounded-2xl bg-[#FCFCF9] text-[#30342F] border border-[#E7E5DB] shadow-sm dark:bg-[#1E2721] dark:text-[#F1EFE6] dark:border-[#2B3730] relative">
              <div className="flex items-center gap-3.5 mb-6">
                <div className="p-3 bg-[#E4EEE9] dark:bg-[#23382E] rounded-xl border border-[#087D60]/20 text-[#087D60] dark:text-[#55C7A6]">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Bảng Vẽ Đồng Bộ
                  </h2>
                  <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                    Phác thảo sơ đồ tư duy & công thức trực tuyến
                  </p>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                <div>
                  <label className="block text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] uppercase tracking-wider mb-1.5">
                    Tên hiển thị của bạn
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value.substring(0, 20))}
                    placeholder="Ví dụ: Minh Thư, Quốc Anh..."
                    className="w-full bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] focus:border-[#087D60] rounded-xl py-2.5 px-3.5 text-[#30342F] dark:text-[#F1EFE6] outline-none text-sm transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] uppercase tracking-wider mb-1.5">
                    Mã phòng bảng vẽ (Room ID)
                  </label>
                  <input
                    type="text"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    placeholder="Ma phong viet lien khong dau"
                    className="w-full bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] focus:border-[#087D60] rounded-xl py-2.5 px-3.5 text-[#30342F] dark:text-[#F1EFE6] outline-none text-sm font-mono transition-colors"
                  />
                  <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] mt-2 leading-relaxed">
                    Học viên nhập cùng Mã phòng sẽ thấy nét vẽ và vị trí trỏ chuột của nhau theo thời gian thực.
                  </p>
                </div>
              </div>

              <button
                onClick={handleJoinRoom}
                className="w-full py-3 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60] text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Vào bảng vẽ đồng bộ
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ACTIVE COLLABORATIVE CANVAS */}
      {isJoined && (
        <div className="flex-1 flex flex-col relative">
          {/* FLOATING TOP CONTROL PANEL */}
          <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap gap-3 justify-between items-center bg-[#FCFCF9] text-[#30342F] border border-[#E7E5DB] shadow-sm dark:bg-[#1E2721] dark:text-[#F1EFE6] dark:border-[#2B3730] p-3 rounded-2xl">
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-semibold text-[#858579] uppercase tracking-wider">
                Phòng:
              </span>
              <span className="text-xs bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#BCE2D1] font-mono font-semibold px-2.5 py-1 rounded-lg border border-[#087D60]/15">
                {joinedRoomId}
              </span>

              <div className="hidden sm:flex items-center gap-1.5 pl-3 border-l border-[#E7E5DB] dark:border-[#2B3730]">
                <span
                  className={`w-2 h-2 rounded-full ${
                    syncStatus === "connected" ? "bg-[#087D60]" : "bg-[#B47B2B]"
                  }`}
                />
                <span className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
                  {syncStatus === "connected" ? "Đã đồng bộ Yjs" : "Đang kết nối..."}
                </span>
              </div>
            </div>

            {/* Middle Quick Tools */}
            <div className="flex items-center gap-1 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] p-1 rounded-xl">
              {[
                { id: "pencil", icon: Edit2, label: "Bút vẽ" },
                { id: "rect", icon: Square, label: "Chữ nhật" },
                { id: "circle", icon: CircleIcon, label: "Hình tròn" },
                { id: "line", icon: Minus, label: "Đường thẳng" },
                { id: "arrow", icon: ArrowUpRight, label: "Mũi tên" },
                { id: "text", icon: Type, label: "Văn bản" },
                { id: "eraser", icon: Eraser, label: "Tẩy" },
                { id: "pan", icon: Move, label: "Di chuyển" },
              ].map((item) => {
                const Icon = item.icon;
                const isSelected = tool === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTool(item.id as any)}
                    className={`p-2 rounded-lg transition-colors relative group cursor-pointer ${
                      isSelected
                        ? "bg-[#087D60] text-white dark:bg-[#17A17D]"
                        : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6] hover:bg-[#FCFCF9] dark:hover:bg-[#23382E]"
                    }`}
                    title={item.label}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 text-[10px] bg-[#FCFCF9] dark:bg-[#1E2721] text-[#30342F] dark:text-[#F1EFE6] px-2 py-1 rounded pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap border border-[#E7E5DB] dark:border-[#2B3730] shadow-sm">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right Action Triggers */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] dark:text-[#9BA59B] text-xs">
                <Users className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
                <span className="font-mono tabular-nums">{peers.length + 1}</span>
                <div className="flex -space-x-1.5 ml-0.5">
                  <div
                    className="w-4 h-4 rounded-full border border-[#FCFCF9] dark:border-[#1E2721] flex items-center justify-center text-[8px] font-bold text-white shrink-0"
                    style={{ backgroundColor: userColor }}
                    title={`Bạn: ${userName}`}
                  >
                    T
                  </div>
                  {peers.map((peer, idx) => (
                    <div
                      key={idx}
                      className="w-4 h-4 rounded-full border border-[#FCFCF9] dark:border-[#1E2721] flex items-center justify-center text-[8px] font-bold text-white shrink-0"
                      style={{ backgroundColor: peer.color }}
                      title={peer.name}
                    >
                      {peer.name.charAt(0).toUpperCase()}
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={copyRoomLink}
                className="p-2 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] transition-colors cursor-pointer"
                title="Sao chép liên kết phòng"
              >
                {linkCopied ? (
                  <Check className="w-4 h-4 text-[#087D60]" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>

              <button
                onClick={handleExportPNG}
                className="p-2 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] transition-colors cursor-pointer"
                title="Tải bảng vẽ PNG"
              >
                <Download className="w-4 h-4" />
              </button>

              <button
                onClick={handleLeaveRoom}
                className="px-3 py-1.5 rounded-xl bg-[#F9E8E6] hover:bg-[#f2d6d2] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-[#9E382E] dark:text-[#F0ABA4] text-xs font-medium transition-colors cursor-pointer"
              >
                Rời phòng
              </button>
            </div>
          </div>

          {/* FLOATING DRAW SETTINGS (LEFT RAIL) */}
          <div className="absolute top-24 left-4 z-20 flex flex-col gap-3.5 bg-[#FCFCF9] text-[#30342F] border border-[#E7E5DB] shadow-sm dark:bg-[#1E2721] dark:text-[#F1EFE6] dark:border-[#2B3730] p-3.5 rounded-2xl w-44">
            <div>
              <div className="flex items-center gap-1.5 mb-2 text-[#858579] dark:text-[#9BA59B] text-xs font-semibold">
                <Palette className="w-3.5 h-3.5" />
                <span>Màu bút</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {DRAW_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    onClick={() => setCurrentColor(c.hex)}
                    className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
                      currentColor === c.hex
                        ? "border-[#087D60] dark:border-[#55C7A6] scale-110 ring-1 ring-[#087D60]"
                        : "border-[#E7E5DB] dark:border-[#2B3730] hover:scale-105"
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>

            <div className="border-t border-[#E7E5DB] dark:border-[#2B3730] pt-3">
              <div className="flex justify-between items-center text-xs mb-1.5 text-[#858579] dark:text-[#9BA59B] font-semibold">
                <span>Độ dày</span>
                <span className="font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6]">
                  {thickness}px
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="12"
                step="1"
                value={thickness}
                onChange={(e) => setThickness(parseInt(e.target.value, 10))}
                className="w-full accent-[#087D60] h-1.5 bg-[#E7E5DB] dark:bg-[#2B3730] rounded cursor-pointer"
              />
            </div>

            <div className="border-t border-[#E7E5DB] dark:border-[#2B3730] pt-3 grid grid-cols-2 gap-2">
              <button
                onClick={handleUndo}
                className="py-1.5 px-1.5 rounded-lg bg-[#F3F1E6] hover:bg-[#E4EEE9] border border-[#E7E5DB] text-[#30342F] dark:bg-[#18201B] dark:hover:bg-[#23382E] dark:border-[#2B3730] dark:text-[#F1EFE6] transition-colors flex items-center justify-center gap-1 text-[11px] cursor-pointer"
                title="Hoàn tác"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Hoàn tác
              </button>
              <button
                onClick={() => setConfirmClear(true)}
                className="py-1.5 px-1.5 rounded-lg bg-[#F9E8E6] hover:bg-[#f2d6d2] border border-[#E8C5C0] dark:bg-[#35201E] dark:border-[#59322F] text-[#9E382E] dark:text-[#F0ABA4] transition-colors flex items-center justify-center gap-1 text-[11px] cursor-pointer"
                title="Xóa toàn bộ bảng"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa hết
              </button>
            </div>

            {confirmClear && (
              <div className="p-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-[11px] space-y-2">
                <p className="text-[#9E382E] dark:text-[#F0ABA4] font-medium">
                  Xóa toàn bộ nét vẽ?
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={executeClearAll}
                    className="flex-1 py-1 rounded bg-[#9E382E] text-white font-medium cursor-pointer"
                  >
                    Xác nhận
                  </button>
                  <button
                    onClick={() => setConfirmClear(false)}
                    className="p-1 rounded border border-[#E8C5C0] text-[#9E382E] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* FLOATING ZOOM CONTROLS */}
          <div className="absolute bottom-6 left-4 z-20 flex items-center gap-1.5 bg-[#FCFCF9] border border-[#E7E5DB] shadow-sm dark:bg-[#1E2721] dark:border-[#2B3730] p-1.5 rounded-xl">
            <button
              onClick={() => handleZoom(0.8)}
              className="p-1.5 rounded-lg bg-[#F3F1E6] hover:bg-[#E4EEE9] text-[#30342F] dark:bg-[#18201B] dark:hover:bg-[#23382E] dark:text-[#F1EFE6] transition-colors cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => handleZoom(1)}
              className="px-2.5 py-1 rounded-lg bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] font-mono tabular-nums text-[11px] font-semibold cursor-pointer"
              title="Đặt lại 100%"
            >
              {Math.round(zoom * 100)}%
            </button>

            <button
              onClick={() => handleZoom(1.2)}
              className="p-1.5 rounded-lg bg-[#F3F1E6] hover:bg-[#E4EEE9] text-[#30342F] dark:bg-[#18201B] dark:hover:bg-[#23382E] dark:text-[#F1EFE6] transition-colors cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* COLLABORATIVE CANVAS STAGE */}
          <div
            ref={containerRef}
            className="flex-1 w-full h-full relative cursor-crosshair bg-[#FCFCF9] dark:bg-[#141A16] overflow-hidden transition-colors duration-200"
          >
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseLeave}
              onWheel={handleWheel}
              className="block w-full h-full"
            />

            {textPosition && (
              <div
                className="absolute p-2.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60] shadow-lg"
                style={{
                  left: textPosition.x * zoom + panOffset.x,
                  top: textPosition.y * zoom + panOffset.y,
                  transform: "translate(-50%, -10px)",
                }}
              >
                <textarea
                  ref={textInputRef}
                  value={typingText}
                  onChange={(e) => setTypingText(e.target.value)}
                  onBlur={handleTextSubmit}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleTextSubmit();
                    }
                  }}
                  placeholder="Nhập nội dung... nhấn Enter"
                  className="w-48 min-h-[50px] bg-[#F3F1E6] dark:bg-[#18201B] text-[#30342F] dark:text-[#F1EFE6] p-2 text-xs rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] outline-none resize-none focus:border-[#087D60]"
                />
                <div className="flex justify-between items-center mt-1 text-[10px] text-[#858579]">
                  <span>Shift + Enter xuống dòng</span>
                  <button
                    onClick={handleTextSubmit}
                    className="text-[#087D60] dark:text-[#55C7A6] font-semibold hover:underline cursor-pointer"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
