import { Moon, Sun, Lightbulb, BarChart4, Filter, RotateCcw } from "lucide-react";
import { useAppTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { DateRangeFilter } from "./DateRangeFilter";
import { useState } from "react";

interface DashboardHeaderProps {
  title: string;
  totalPatients?: number;
  activeAlerts?: number;
  dataFreshness?: string;
  onInsights?: () => void;
  onTransanalytical?: () => void;
  onFilter?: () => void;
  filterActive?: boolean;
}

export function DashboardHeader({
  title,
  totalPatients,
  activeAlerts,
  dataFreshness,
  onInsights,
  onFilter,
  filterActive,
  onTransanalytical,
}: DashboardHeaderProps) {
  const { isDark, toggleTheme } = useAppTheme();
  const [showInfo, setShowInfo] = useState(false);

  return (
    <header className="flex flex-col gap-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-m">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary">
            <span className="font-heading text-400 font-bold text-primary-foreground">M</span>
          </div>
          <div>
            <h1 className="m-0 font-heading text-500 font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            <p className="m-0 text-200 text-muted-foreground">
              Own Your Intelligence
            </p>
          </div>
        </div>

        <div className="flex items-center gap-m">
          <DateRangeFilter />
          {onFilter && (
            <button
              type="button"
              onClick={onFilter}
              className={cn(
                "inline-flex items-center gap-s rounded-xl border bg-card px-m py-s text-200 text-card-foreground transition-colors",
                "shadow-[var(--elevation-card)] hover:bg-accent",
                filterActive
                  ? "border-primary text-primary"
                  : "border-card-stroke",
              )}
              aria-label="Toggle filters"
            >
              <Filter className="icon-size-200" />
              <span className="hidden sm:inline">Filters</span>
              {filterActive && (
                <span className="flex size-4 items-center justify-center rounded-full bg-primary text-100 font-bold text-primary-foreground">
                  !
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInfo(!showInfo)}
            className={cn(
              "inline-flex items-center gap-s rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground transition-colors",
              "shadow-[var(--elevation-card)] hover:bg-accent",
            )}
            aria-label="Show context info"
          >
            <Lightbulb className="icon-size-200 text-mc-peach" />
            <span className="hidden sm:inline">Context</span>
          </button>
          {onTransanalytical && (
            <button
              type="button"
              onClick={onTransanalytical}
              className={cn(
                "inline-flex items-center gap-s rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground transition-colors",
                "shadow-[var(--elevation-card)] hover:bg-accent",
              )}
              aria-label="Transanalytical Workflows"
            >
              <RotateCcw className="icon-size-200 text-mc-mint" />
              <span className="hidden sm:inline">Writeback</span>
            </button>
          )}
          {onInsights && (
            <button
              type="button"
              onClick={onInsights}
              className={cn(
                "inline-flex items-center gap-s rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground transition-colors",
                "shadow-[var(--elevation-card)] hover:bg-accent",
              )}
              aria-label="Deep Insights"
            >
              <BarChart4 className="icon-size-200 text-mc-peach" />
              <span className="hidden sm:inline">Insights</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            className={cn(
              "inline-flex items-center gap-s rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground transition-colors",
              "shadow-[var(--elevation-card)] hover:bg-accent",
            )}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDark ? <Sun className="icon-size-200" /> : <Moon className="icon-size-200" />}
          </button>
        </div>
      </div>

      {showInfo && (
        <div className="animate-fade-in-up rounded-2xl border border-card-stroke bg-card p-xl shadow-[var(--elevation-card)]">
          <div className="grid gap-l md:grid-cols-3">
            <div>
              <p className="m-0 text-200 font-medium text-muted-foreground">Data Model</p>
              <p className="m-0 mt-xs text-300 text-card-foreground">
                OMOP Healthcare CDM &mdash; 5 tables, 41 columns
              </p>
            </div>
            <div>
              <p className="m-0 text-200 font-medium text-muted-foreground">Data Freshness</p>
              <p className="m-0 mt-xs text-300 text-card-foreground">
                {dataFreshness ?? "Real-time via Direct Lake"}
              </p>
            </div>
            <div>
              <p className="m-0 text-200 font-medium text-muted-foreground">Coverage</p>
              <p className="m-0 mt-xs text-300 text-card-foreground">
                {totalPatients != null ? `${totalPatients.toLocaleString()} patients` : "Loading..."}
              </p>
            </div>
          </div>
        </div>
      )}

      {activeAlerts != null && activeAlerts > 0 && (
        <div className="animate-fade-in-up flex items-center gap-m rounded-2xl border border-mc-peach/40 bg-warning-subtle px-xl py-m">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-mc-peach/20">
            <span className="text-200 font-bold text-warning-foreground">!</span>
          </div>
          <p className="m-0 flex-1 text-200 text-warning-foreground">
            {activeAlerts} data quality alert{activeAlerts !== 1 ? "s" : ""} detected. Review the alerts panel for details.
          </p>
          <button
            type="button"
            className="rounded-lg border border-mc-peach/40 px-m py-xs text-200 font-medium text-warning-foreground transition-colors hover:bg-mc-peach/10"
          >
            View alerts
          </button>
        </div>
      )}
    </header>
  );
}
