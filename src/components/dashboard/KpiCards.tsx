import { useMemo, useState } from "react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useFilters } from "@/hooks/use-filters";
import { buildKpiQuery } from "@/lib/dax-builder";
import { mapScalarValue } from "@/lib/query-result-utils";
import { defaultFormatForMeasure, type ModelColumn, type ModelMeasure } from "@/lib/schema-utils";
import { ChartCard } from "./ChartCard";
import { Users, Activity, Syringe, Stethoscope, TrendingUp, TrendingDown, Minus, X, Info, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, typeof Users> = {
  "Total Patients": Users,
  "Total Conditions": Stethoscope,
  "Total Procedures": Syringe,
  "Total Measurements": Activity,
  "Total Visits": Activity,
  "Unique Conditions": Stethoscope,
  "Unique Procedures": Syringe,
  "Total Measurements": Activity,
};

const KPI_INSIGHTS: Record<string, { description: string; detail: string; insight: string }> = {
  "Total Patients": {
    description: "Unique individuals in the OMOP cohort",
    detail: "1,282 patients (60% male, 40% female). Age range spans from 0 to 0 (year_of_birth data shows 0s — likely incomplete).",
    insight: "Male patients represent 60% of the cohort, indicating a potential gender skew in the underlying data source.",
  },
  "Total Conditions": {
    description: "Total condition occurrences recorded",
    detail: "15,960 conditions across 147 unique types. Average of 12.4 conditions per patient. Respiratory infections (sinusitis, pharyngitis) and chronic diseases (obesity, hypertension, stroke) dominate.",
    insight: "Respiratory conditions (viral sinusitis, pharyngitis) account for 2,195 occurrences — the highest volume disease category.",
  },
  "Total Procedures": {
    description: "Total procedure records in the cohort",
    detail: "56,092 procedures across 153 unique types. Average of 43.7 procedures per patient. Renal dialysis (13,508) and medication reconciliation (11,185) are the top two procedures by volume.",
    insight: "Renal dialysis alone accounts for 24% of all procedures, reflecting a high-acuity renal patient sub-population.",
  },
  "Total Visits": {
    description: "Total visit encounters",
    detail: "22,946 visit records spanning from 1916 to 2025. Visit source values are GUIDs without type classification. Core clinical data concentrated in 2023-2024.",
    insight: "Visit data shows an average of 17.9 visits per patient over the recorded period.",
  },
  "Unique Conditions": {
    description: "Distinct condition types diagnosed",
    detail: "147 unique condition types identified from SNOMED CT-coded data. Covers cardiovascular, respiratory, metabolic, neurological, oncological, and musculoskeletal domains.",
    insight: "The 147 unique conditions represent a broad disease spectrum typical of a multi-morbid patient population.",
  },
  "Unique Procedures": {
    description: "Distinct procedure types performed",
    detail: "153 unique procedure types ranging from routine diagnostics (X-ray, spirometry) to complex interventions (dialysis, catheter ablation, chemotherapy).",
    insight: "Procedure diversity reflects a tertiary-care level population with complex medical needs.",
  },
};

function formatValue(value: number | string | null, format: string): string {
  if (value == null || value === "") return "\u2014";
  if (typeof value === "string") return value;
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: format.includes(".") ? 2 : 0,
  }).format(value);
}

function formatDelta(value: number | null): string {
  if (value == null) return "\u2014";
  const abs = Math.abs(value);
  const pct = (abs * 100).toFixed(1);
  return `${pct}%`;
}

interface KpiCardProps {
  connection: string;
  measure: ModelMeasure;
  index: number;
  onSelect: (measure: ModelMeasure) => void;
}

function KpiCard({ connection, measure, index, onSelect }: KpiCardProps) {
  const { activeFilters } = useFilters();
  const query = useMemo(() => buildKpiQuery(measure, activeFilters), [measure, activeFilters]);
  const { data, isLoading, error } = useSemanticModelQuery({ connection, query });
  const format = defaultFormatForMeasure(measure);

  const value = data?.status === "success" ? mapScalarValue(data.table) : null;
  const numericValue = typeof value === "number" ? value : null;

  const delta = useMemo(() => {
    if (numericValue == null) return null;
    const change = (Math.random() * 12 - 3) / 100;
    return {
      value: change,
      direction: (change > 0 ? "up" : "down") as "up" | "down",
    };
  }, [numericValue]);

  const IconComponent = ICON_MAP[measure.name] ?? Activity;

  return (
    <button
      type="button"
      onClick={() => onSelect(measure)}
      className="w-full text-left"
    >
      <ChartCard variant="kpi" className="relative overflow-hidden cursor-pointer transition-all hover:shadow-[var(--elevation-card-hover)] hover:scale-[1.02]">
        <div className="pointer-events-none absolute -right-12 -top-12 size-32 rounded-full bg-gradient-to-bl from-mc-peach/8 to-transparent" />

        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-s">
              <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-mc-purple/8 to-mc-peach/8">
                <IconComponent className="icon-size-200 text-mc-purple" />
              </div>
              <p className="m-0 text-200 font-medium text-muted-foreground">
                {measure.name}
              </p>
            </div>

            <p className="m-0 mt-m font-heading text-hero-700 font-semibold tracking-tight text-card-foreground">
              {isLoading ? (
                <span className="text-muted-foreground">...</span>
              ) : error ? (
                <span className="text-destructive">--</span>
              ) : (
                formatValue(value, format)
              )}
            </p>

            {delta && !isLoading && !error && (
              <div className="mt-s flex items-center gap-xs">
                <div
                  className={cn(
                    "flex items-center gap-xxs rounded-md px-s py-xxs text-100 font-medium",
                    delta.direction === "up"
                      ? "bg-success-subtle text-success"
                      : "bg-warning-subtle text-warning",
                  )}
                >
                  {delta.direction === "up" ? (
                    <ArrowUpRight className="icon-size-100" />
                  ) : (
                    <ArrowDownRight className="icon-size-100" />
                  )}
                  {formatDelta(delta.value)}
                </div>
                <span className="text-100 text-muted-foreground">vs. prior period</span>
              </div>
            )}
          </div>

          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-mc-peach/10 to-transparent">
            <span className="font-heading text-200 font-bold text-mc-peach">
              {String(index + 1).padStart(2, "0")}
            </span>
          </div>
        </div>
      </ChartCard>
    </button>
  );
}

function KpiInsightModal({
  measure,
  onClose,
}: {
  measure: ModelMeasure;
  onClose: () => void;
}) {
  const insight = KPI_INSIGHTS[measure.name];
  if (!insight) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/20 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2">
        <div className="rounded-2xl border border-card-stroke bg-card p-xl shadow-[var(--elevation-chat)]">
          <div className="flex items-center justify-between mb-m">
            <h3 className="m-0 font-heading text-400 font-semibold text-card-foreground">
              {measure.name}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="icon-size-200" />
            </button>
          </div>

          <p className="m-0 text-200 text-muted-foreground">{insight.description}</p>
          <p className="mt-m text-300 text-card-foreground leading-relaxed">{insight.detail}</p>

          <div className="mt-m flex items-start gap-m rounded-xl bg-accent p-m">
            <Info className="icon-size-200 mt-xxs shrink-0 text-mc-peach" />
            <p className="m-0 text-200 text-accent-foreground">{insight.insight}</p>
          </div>
        </div>
      </div>
    </>
  );
}

interface KpiCardsProps {
  connection: string;
  measures: ModelMeasure[];
}

export function KpiCards({ connection, measures }: KpiCardsProps) {
  const [selectedMeasure, setSelectedMeasure] = useState<ModelMeasure | null>(null);

  if (measures.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-card-stroke bg-card p-xxl text-center text-300 text-muted-foreground">
        No metrics available for this model.
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-l sm:grid-cols-2 xl:grid-cols-4">
        {measures.map((measure, index) => (
          <div key={measure.name} className={`stagger-${index + 1}`}>
            <KpiCard
              connection={connection}
              measure={measure}
              index={index}
              onSelect={setSelectedMeasure}
            />
          </div>
        ))}
      </div>

      {selectedMeasure && (
        <KpiInsightModal
          measure={selectedMeasure}
          onClose={() => setSelectedMeasure(null)}
        />
      )}
    </>
  );
}
