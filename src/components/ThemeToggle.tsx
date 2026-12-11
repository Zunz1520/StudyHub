import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { motion } from "motion/react";

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      id="theme-toggle-btn"
      type="button"
      onClick={toggleTheme}
      className="relative h-9 w-9 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9] hover:text-[#244B3B] dark:hover:bg-[#23382E] transition-colors duration-200 cursor-pointer active:scale-95 flex items-center justify-center overflow-hidden shrink-0"
      aria-label={theme === "dark" ? "Chuyển sang chế độ Sáng ấm" : "Chuyển sang chế độ Tối rừng thông"}
      title={theme === "dark" ? "Chế độ Sáng (Warm Editorial)" : "Chế độ Tối (Deep Forest)"}
    >
      <motion.div
        initial={false}
        animate={{
          y: theme === "dark" ? 0 : 26,
          opacity: theme === "dark" ? 1 : 0,
          rotate: theme === "dark" ? 0 : 40,
        }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="absolute"
      >
        <Moon className="w-4 h-4 text-[#17A17D]" />
      </motion.div>

      <motion.div
        initial={false}
        animate={{
          y: theme === "light" ? 0 : -26,
          opacity: theme === "light" ? 1 : 0,
          rotate: theme === "light" ? 0 : -40,
        }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="absolute"
      >
        <Sun className="w-4 h-4 text-[#087D60]" />
      </motion.div>
    </button>
  );
}
