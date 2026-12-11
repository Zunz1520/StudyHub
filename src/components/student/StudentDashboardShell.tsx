import React from "react";
import {
  Award,
  BarChart3,
  Compass,
  FolderTree,
  LayoutDashboard,
  Target,
} from "lucide-react";

export type StudentDashboardSubTab =
  | "overview"
  | "analytics"
  | "knowledge-map"
  | "learning-path"
  | "goals"
  | "achievements";

interface StudentDashboardShellProps {
  activeSubTab: StudentDashboardSubTab;
  onSubTabChange: (subTab: StudentDashboardSubTab) => void;
  notification: { text: string; type: "success" | "info" } | null;
  children: React.ReactNode;
}

const SUB_TABS: Array<{
  id: StudentDashboardSubTab;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: "overview",
    label: "Tổng quan",
    icon: <LayoutDashboard className="w-3.5 h-3.5" />,
  },
  {
    id: "analytics",
    label: "Phân tích học tập",
    icon: <BarChart3 className="w-3.5 h-3.5" />,
  },
  {
    id: "knowledge-map",
    label: "Bản đồ kiến thức",
    icon: <FolderTree className="w-3.5 h-3.5" />,
  },
  {
    id: "learning-path",
    label: "Lộ trình của tôi",
    icon: <Compass className="w-3.5 h-3.5" />,
  },
  {
    id: "goals",
    label: "Mục tiêu ngày",
    icon: <Target className="w-3.5 h-3.5" />,
  },
  {
    id: "achievements",
    label: "Thành tích",
    icon: <Award className="w-3.5 h-3.5" />,
  },
];

export default function StudentDashboardShell({
  activeSubTab,
  onSubTabChange,
  notification,
  children,
}: StudentDashboardShellProps) {
  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto w-full pb-16">
      {notification && (
        <div
          role="status"
          className={`fixed top-16 right-6 z-50 px-4 py-2.5 rounded-xl shadow-md border text-xs font-medium ${
            notification.type === "success"
              ? "bg-[#E4EEE9] border-[#087D60]/30 text-[#244B3B]"
              : "bg-[#FCFCF9] border-[#E7E5DB] text-[#30342F]"
          }`}
        >
          {notification.text}
        </div>
      )}

      {/* Sub-navigation bar matching StudyHub warm editorial surface */}
      <nav
        aria-label="Phân khu Bảng điều khiển học sinh"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#E7E5DB] dark:border-[#2B3730]"
      >
        {SUB_TABS.map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSubTabChange(tab.id)}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer border-b-2 ${
                isActive
                  ? "border-[#087D60] text-[#244B3B] dark:text-[#55C7A6] bg-[#FCFCF9] dark:bg-[#1E2721] font-semibold"
                  : "border-transparent text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {children}
    </div>
  );
}
