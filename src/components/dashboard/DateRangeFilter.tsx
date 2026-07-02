import { type DatePreset, useDateRange } from "@/hooks/use-date-range";
import { cn } from "@/lib/utils";

const PRESETS: { value: DatePreset; label: string }[] = [
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "6M", label: "6M" },
  { value: "YTD", label: "YTD" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "All" },
];

export function DateRangeFilter() {
  const { range, setPreset } = useDateRange();

  return (
    <div className="inline-flex items-center gap-xxs rounded-xl border border-border bg-card p-xxs shadow-xs">
      {PRESETS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          onClick={() => setPreset(value)}
          className={cn(
            "rounded-lg px-m py-xs text-200 font-medium transition-colors",
            value === range.preset
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground hover:bg-accent",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
