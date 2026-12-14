import type { TrendIndicator } from "@/types/snapshot";

type TrendTone = "positive" | "negative" | "neutral";

const TONE_CLASS: Record<TrendTone, string> = {
  positive:
    "border-[var(--trend-positive-border)] bg-positive-bg text-positive",
  negative: "border-alarm/30 bg-[var(--accent-soft)] text-alarm",
  neutral: "border-hairline bg-surface-elevated text-ink-secondary",
};

const ARROW: Record<TrendIndicator["direction"], string> = {
  up: "↑",
  down: "↓",
  flat: "→",
};

export function TrendBadge({
  trend,
  tone = "positive",
  className,
}: {
  trend: TrendIndicator;
  tone?: TrendTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex w-max max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.6875rem] leading-normal font-bold whitespace-nowrap type-mono ${TONE_CLASS[tone]} ${className ?? ""}`}
    >
      {trend.direction === "flat" ? null : (
        <span aria-hidden="true">{ARROW[trend.direction]}</span>
      )}
      <span>
        {trend.value}
        {trend.label ? ` ${trend.label}` : ""}
      </span>
    </span>
  );
}
