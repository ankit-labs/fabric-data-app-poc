import { useMemo, useState, useEffect, type ReactNode } from "react";
import { useModelSchema } from "@/hooks/use-model-schema";
import { DateRangeContext } from "@/hooks/use-date-range";
import { getDateRange, type DatePreset } from "@/hooks/use-date-range";
import { FilterProvider } from "@/hooks/use-filters";
import type { ActiveFilter } from "@/lib/filter-utils";
import { BreakdownChart } from "./BreakdownChart";
import { DashboardHeader } from "./DashboardHeader";
import { DashboardSkeleton } from "./DashboardSkeleton";
import { DetailGrid } from "./DetailGrid";
import { FilterPanel } from "./FilterPanel";
import { KpiCards } from "./KpiCards";
import { TrendChart } from "./TrendChart";
import { ChartCard } from "./ChartCard";
import { PopulationInsights } from "./PopulationInsights";
import { DiseaseBurden } from "./DiseaseBurden";
import { ProcedureUtilization } from "./ProcedureUtilization";
import { InsightsPage } from "./InsightsPage";
import { TransanalyticalPage } from "@/components/transanalytical/TransanalyticalPage";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight, BarChart3, Table2, Lightbulb, Activity, Stethoscope, Pill, AlertTriangle, BarChart4, Sparkles, Info, Filter, RotateCcw } from "lucide-react";

function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full bg-background px-l py-xxxxl md:px-xxl">
      <div className="mx-auto max-w-7xl space-y-xxxxl">
        {children}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { connection, measures, columns, selections, isLoading, error } = useModelSchema();

  const [preset, setPreset] = useState<DatePreset>("ALL");
  const range = useMemo(() => {
    const { from, to } = getDateRange(preset);
    return { preset, from, to };
  }, [preset]);

  const [showCharts, setShowCharts] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [showTransanalytical, setShowTransanalytical] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);

  useEffect(() => {
    const definitions: { id: string; label: string; find: (c: ModelColumn) => boolean }[] = [
      { id: "gender", label: "Gender", find: (c) => c.name.toLowerCase().includes("gender") && c.table === "OMOP_Person" },
      { id: "conditionCategory", label: "Condition Category", find: (c) => c.name === "condition_source_value" && c.table === "OMOP_ConditionOccurrence" },
      { id: "procedureType", label: "Procedure Type", find: (c) => c.name === "procedure_source_value" && c.table === "OMOP_ProcedureOccurrence" },
    ];
    setActiveFilters((prev) => {
      const next = [...prev];
      let changed = false;
      for (const def of definitions) {
        if (next.some((f) => f.id === def.id)) continue;
        const col = columns.find(def.find);
        if (col) {
          next.push({ id: def.id, label: def.label, table: col.table, column: col.name, values: [] });
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [columns]);

  const tableCount = useMemo(() => {
    return new Set(columns.map((column) => column.table)).size;
  }, [columns]);

  if (isLoading) {
    return (
      <DashboardLayout>
        <DashboardSkeleton />
      </DashboardLayout>
    );
  }

  if (error) {
    return (
      <DashboardLayout>
        <div className="flex min-h-full items-center justify-center p-xxl">
          <div className="max-w-lg rounded-2xl border border-destructive/30 bg-destructive/5 p-xxl">
            <h2 className="m-0 text-400 font-semibold text-destructive">
              Could not load dashboard
            </h2>
            <p className="mt-s text-300 text-muted-foreground">{error.message}</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (showInsights) {
    return (
      <InsightsPage
        connection={connection}
        onBack={() => setShowInsights(false)}
      />
    );
  }

  if (showTransanalytical) {
    return (
      <TransanalyticalPage
        connection={connection}
        onBack={() => setShowTransanalytical(false)}
      />
    );
  }

  const { kpiMeasures, primaryMeasure, categoryColumn, trendColumn, detailMeasures } = selections;
  const canChart = primaryMeasure != null && categoryColumn != null && trendColumn != null;

  return (
    <DateRangeContext.Provider value={{ range, setPreset }}>
      <FilterProvider columns={columns} filters={activeFilters} onFiltersChange={setActiveFilters}>
      {showFilters && <FilterPanel onClose={() => setShowFilters(false)} />}
      <DashboardLayout>
        <DashboardHeader
          title="Clinical Intelligence"
          totalPatients={1282}
          onInsights={() => setShowInsights(true)}
          onTransanalytical={() => setShowTransanalytical(true)}
          onFilter={() => setShowFilters(!showFilters)}
          filterActive={activeFilters.some((f) => f.values.length > 0)}
        />

        <section className="animate-fade-in-up">
          <div className="mb-m flex items-center gap-s">
            <Activity className="icon-size-200 text-mc-peach" />
            <div className="flex-1">
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Key Metrics</h2>
              <p className="m-0 text-200 text-muted-foreground">
                1,282 patients &middot; 15,960 conditions &middot; 56,092 procedures &middot; 22,946 visits
              </p>
            </div>
            <div className="flex items-center gap-xs rounded-xl bg-accent px-m py-xs">
              <Info className="icon-size-200 text-mc-peach" />
              <span className="text-200 text-accent-foreground">Respiratory conditions account for 2,195 occurrences &mdash; highest volume category</span>
            </div>
          </div>
          <KpiCards connection={connection} measures={kpiMeasures} />
        </section>

        <section className="animate-fade-in-up">
          <div className="mb-m flex items-center gap-s">
            <Stethoscope className="icon-size-200 text-mc-mint" />
            <div className="flex-1">
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Cohort Insights</h2>
              <p className="m-0 text-200 text-muted-foreground">Gender demographics and population structure</p>
            </div>
            <div className="flex items-center gap-xs rounded-xl bg-accent px-m py-xs">
              <Info className="icon-size-200 text-mc-mint" />
              <span className="text-200 text-accent-foreground">60% male &middot; 40% female &middot; 12.4 avg conditions/patient</span>
            </div>
          </div>
          <div className="grid gap-l xl:grid-cols-5">
            <PopulationInsights connection={connection} />
          </div>
        </section>

        <section className="animate-fade-in-up">
          <div className="mb-m flex items-center gap-s">
            <Pill className="icon-size-200 text-mc-pink" />
            <div className="flex-1">
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Clinical Profile</h2>
              <p className="m-0 text-200 text-muted-foreground">Disease burden by therapeutic area and procedure utilization</p>
            </div>
            <div className="flex items-center gap-xs rounded-xl bg-accent px-m py-xs">
              <Info className="icon-size-200 text-mc-pink" />
              <span className="text-200 text-accent-foreground">Renal dialysis (13,508) &amp; medication reconciliation (11,185) top procedures</span>
            </div>
          </div>
          <div className="grid gap-l xl:grid-cols-5">
            <DiseaseBurden connection={connection} />
            <ProcedureUtilization connection={connection} />
          </div>
        </section>

        <section className="space-y-m">
          <button
            type="button"
            onClick={() => setShowCharts(!showCharts)}
            className="flex w-full items-center justify-between rounded-2xl border border-card-stroke bg-card px-xl py-m shadow-[var(--elevation-card)] transition-colors hover:bg-accent"
          >
            <div className="flex items-center gap-m">
              <BarChart3 className="icon-size-200 text-mc-peach" />
              <div className="text-left">
                <h3 className="m-0 font-heading text-300 font-semibold text-card-foreground">
                  Trend & Breakdown Analysis
                </h3>
                <p className="m-0 text-200 text-muted-foreground">
                  {primaryMeasure?.name ?? "Metric"} over time and by category
                </p>
              </div>
            </div>
            {showCharts ? (
              <ChevronDown className="icon-size-200 text-muted-foreground" />
            ) : (
              <ChevronRight className="icon-size-200 text-muted-foreground" />
            )}
          </button>

          {showCharts && canChart && (
            <div className="animate-fade-in-up space-y-l">
              <div className="grid gap-l xl:grid-cols-5">
                <TrendChart
                  connection={connection}
                  dimension={trendColumn}
                  measure={primaryMeasure}
                />
                <BreakdownChart
                  connection={connection}
                  dimension={categoryColumn}
                  measure={primaryMeasure}
                />
              </div>
            </div>
          )}
        </section>

        <section className="space-y-m">
          <button
            type="button"
            onClick={() => setShowGrid(!showGrid)}
            className="flex w-full items-center justify-between rounded-2xl border border-card-stroke bg-card px-xl py-m shadow-[var(--elevation-card)] transition-colors hover:bg-accent"
          >
            <div className="flex items-center gap-m">
              <Table2 className="icon-size-200 text-mc-mint" />
              <div className="text-left">
                <h3 className="m-0 font-heading text-300 font-semibold text-card-foreground">
                  Detail Data
                </h3>
                <p className="m-0 text-200 text-muted-foreground">
                  {categoryColumn?.name?.includes("condition_source") ? "Condition" : categoryColumn?.name?.includes("procedure_source") ? "Procedure" : categoryColumn?.name?.replace(/_/g, " ") ?? "Category"} with {detailMeasures.length} measure{detailMeasures.length !== 1 ? "s" : ""}
                </p>
              </div>
            </div>
            {showGrid ? (
              <ChevronDown className="icon-size-200 text-muted-foreground" />
            ) : (
              <ChevronRight className="icon-size-200 text-muted-foreground" />
            )}
          </button>

          {showGrid && canChart && (
            <div className="animate-fade-in-up">
              <DetailGrid
                connection={connection}
                dimension={categoryColumn}
                measures={detailMeasures}
              />
            </div>
          )}
        </section>

        <footer className="flex items-center justify-between border-t border-border pt-xl text-200 text-muted-foreground">
          <div className="flex items-center gap-m">
            <Lightbulb className="icon-size-200 text-mc-peach" />
            <span>Powered by MathCo &middot; Own Your Intelligence</span>
          </div>
          <div className="flex items-center gap-l">
            <span>{measures.length} metrics</span>
            <span>{tableCount} tables</span>
            <span>{columns.length} dimensions</span>
          </div>
        </footer>
      </DashboardLayout>

      <ChatPanel
        connection={connection}
        measures={[...measures, ...selections.kpiMeasures].filter((m, i, arr) => arr.findIndex((x) => x.name === m.name) === i)}
        columns={columns}
      />
      </FilterProvider>
    </DateRangeContext.Provider>
  );
}
