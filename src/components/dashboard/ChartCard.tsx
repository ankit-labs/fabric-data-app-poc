import type { ReactNode, ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { ChevronDown, Maximize2, Info } from "lucide-react";

interface ChartCardProps {
  title: string;
  subtitle?: string | null;
  className?: string;
  children: ReactNode;
  variant?: "default" | "kpi" | "inset";
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  onDrill?: () => void;
  info?: string;
  headerAction?: ReactNode;
}

export function ChartCard({
  title,
  subtitle,
  className,
  children,
  variant = "default",
  expandable,
  expanded,
  onToggle,
  onDrill,
  info,
}: ChartCardProps) {
  if (variant === "kpi") {
    return (
      <section
        className={cn(
          "relative flex flex-col overflow-hidden rounded-2xl border border-card-stroke bg-card p-xl",
          "shadow-[var(--elevation-card)] transition-all hover:shadow-[var(--elevation-card-hover)]",
          "animate-fade-in-up",
          className,
        )}
      >
        <div className="pointer-events-none absolute -right-12 -top-12 size-32 rounded-full bg-gradient-to-bl from-mc-peach/8 to-transparent" />
        {children}
      </section>
    );
  }

  return (
    <section
      className={cn(
        "flex min-h-[340px] flex-col overflow-hidden rounded-2xl border border-card-stroke bg-card",
        "shadow-[var(--elevation-card)] transition-all hover:shadow-[var(--elevation-card-hover)]",
        "animate-fade-in-up",
        className,
      )}
    >
      <header className="flex items-center justify-between gap-m border-b border-card-stroke px-xl py-m">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-s">
            <h2 className="m-0 truncate font-heading text-300 font-semibold text-card-foreground">
              {title}
            </h2>
            {info && (
              <span
                className="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                title={info}
              >
                <Info className="icon-size-100" />
              </span>
            )}
          </div>
          {subtitle ? (
            <p className="m-0 mt-xxs truncate text-200 text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-xs">
          {onDrill && (
            <button
              type="button"
              onClick={onDrill}
              className="flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              title="Drill through"
            >
              <Maximize2 className="icon-size-200" />
            </button>
          )}
          {expandable && onToggle && (
            <button
              type="button"
              onClick={onToggle}
              className={cn(
                "flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                expanded && "rotate-180",
              )}
              title={expanded ? "Collapse" : "Expand"}
            >
              <ChevronDown className="icon-size-200" />
            </button>
          )}
        </div>
      </header>
      <div className={cn("min-h-0 flex-1", expanded ? "" : "p-xl")}>
        {children}
      </div>
    </section>
  );
}
