import React from "react";

interface EditorialCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}

export function EditorialCard({
  children,
  className = "",
  padding = "md",
  interactive = false,
  ...rest
}: EditorialCardProps) {
  const padClass =
    padding === "none"
      ? ""
      : padding === "sm"
      ? "p-4"
      : padding === "lg"
      ? "p-7"
      : "p-5";

  return (
    <div
      className={`rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] shadow-[0_1px_2px_rgba(36,75,59,0.04)] ${
        interactive
          ? "transition-colors duration-200 hover:border-[#087D60]/40 dark:hover:border-[#17A17D]/40"
          : ""
      } ${padClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

interface EditorialButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function EditorialButton({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...rest
}: EditorialButtonProps) {
  const variantClasses =
    variant === "primary"
      ? "bg-[#087D60] hover:bg-[#244B3B] text-white border border-transparent dark:bg-[#17A17D] dark:hover:bg-[#087D60]"
      : variant === "secondary"
      ? "bg-[#E4EEE9] hover:bg-[#d5e6dd] text-[#244B3B] border border-[#087D60]/15 dark:bg-[#23382E] dark:hover:bg-[#2b4539] dark:text-[#D5EBE1]"
      : variant === "outline"
      ? "bg-[#FCFCF9] hover:bg-[#F3F1E6] text-[#30342F] border border-[#E7E5DB] dark:bg-[#1E2721] dark:hover:bg-[#253029] dark:text-[#F1EFE6] dark:border-[#2B3730]"
      : "bg-transparent hover:bg-[#F3F1E6] text-[#858579] hover:text-[#30342F] border border-transparent dark:text-[#9BA59B] dark:hover:bg-[#23382E] dark:hover:text-[#F1EFE6]";

  const sizeClasses =
    size === "sm"
      ? "px-3 py-1.5 text-xs rounded-xl"
      : size === "lg"
      ? "px-5 py-3 text-sm rounded-xl"
      : "px-4 py-2 text-xs rounded-xl";

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface SectionHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeader({
  kicker,
  title,
  subtitle,
  action,
  className = "",
}: SectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-3 ${className}`}>
      <div className="space-y-1 min-w-0">
        {kicker && (
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#087D60] dark:text-[#55C7A6]">
            {kicker}
          </p>
        )}
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tracking-tight leading-snug">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface EditorialBadgeProps {
  children: React.ReactNode;
  tone?: "sage" | "neutral" | "amber" | "rose";
  className?: string;
}

export function EditorialBadge({
  children,
  tone = "sage",
  className = "",
}: EditorialBadgeProps) {
  const toneClasses =
    tone === "sage"
      ? "bg-[#E4EEE9] text-[#244B3B] border-[#087D60]/15 dark:bg-[#23382E] dark:text-[#BCE2D1] dark:border-[#17A17D]/30"
      : tone === "amber"
      ? "bg-[#F6EEDF] text-[#7A5418] border-[#DFC99B] dark:bg-[#332A1C] dark:text-[#E9C98E] dark:border-[#534227]"
      : tone === "rose"
      ? "bg-[#F9E8E6] text-[#9E382E] border-[#E8C5C0] dark:bg-[#35201E] dark:text-[#F0ABA4] dark:border-[#59322F]"
      : "bg-[#F3F1E6] text-[#858579] border-[#E7E5DB] dark:bg-[#253029] dark:text-[#9BA59B] dark:border-[#2B3730]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-medium whitespace-nowrap ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
}

interface ProgressMeterProps {
  value: number;
  label?: string;
  valueText?: string;
  height?: "sm" | "md";
}

export function ProgressMeter({
  value,
  label,
  valueText,
  height = "sm",
}: ProgressMeterProps) {
  const safeValue = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

  return (
    <div className="space-y-1.5">
      {(label || valueText) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label && (
            <span className="text-[#858579] dark:text-[#9BA59B] font-medium truncate">
              {label}
            </span>
          )}
          {valueText && (
            <span className="font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#BCE2D1] shrink-0">
              {valueText}
            </span>
          )}
        </div>
      )}
      <div
        className={`w-full rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden ${
          height === "md" ? "h-2.5" : "h-1.5"
        }`}
      >
        <div
          className="h-full rounded-full bg-[#087D60] dark:bg-[#17A17D] transition-all duration-300"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}
