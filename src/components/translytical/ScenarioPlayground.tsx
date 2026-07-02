import { useState, useMemo, useCallback } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import {
  calculateImpact,
  formatMetric,
  type PharmaBrand,
  type AccessMetrics,
  type ScenarioChange,
} from "@/data/pharma-mock-data";
import { cn } from "@/lib/utils";
import { ArrowRight, TrendingUp, TrendingDown, Minus } from "lucide-react";

const SCENARIO_METRICS: { key: keyof AccessMetrics; label: string; step: number; min: number; max: number }[] = [
  { key: "rebatePct", label: "Rebate %", step: 1, min: 10, max: 60 },
  { key: "netPrice", label: "Net price ($)", step: 100, min: 3000, max: 25000 },
  { key: "formularyTier", label: "Formulary tier", step: 1, min: 1, max: 3 },
];

function DeltaBadge({ value, suffix = "" }: { value: number; suffix?: string }) {
  if (value === 0) return <Minus className="icon-size-200 text-muted-foreground" />;
  const isUp = value > 0;
  const isFavorable = (value > 0 && suffix !== "%") || (value < 0 && suffix === "%");
  return (
    <span className={cn(
      "inline-flex items-center gap-xxs rounded-md px-s py-xxs text-200 font-medium",
      isFavorable ? "bg-success-subtle text-success" : "bg-warning-subtle text-warning",
    )}>
      {isUp ? <TrendingUp className="icon-size-200" /> : <TrendingDown className="icon-size-200" />}
      {isUp ? "+" : ""}{Math.round(value)}{suffix}
    </span>
  );
}

interface ScenarioPlaygroundProps {
  brands: PharmaBrand[];
}

export function ScenarioPlayground({ brands }: ScenarioPlaygroundProps) {
  const theme = useCssTheme();
  const ownedBrands = brands.filter((b) => b.isOwnBrand);

  const [selectedBrand, setSelectedBrand] = useState(ownedBrands[0]!.id);
  const [selectedMetric, setSelectedMetric] = useState(SCENARIO_METRICS[0]!.key);
  const [sliderValue, setSliderValue] = useState(0);

  const brand = brands.find((b) => b.id === selectedBrand) ?? ownedBrands[0]!;
  const metricDef = SCENARIO_METRICS.find((m) => m.key === selectedMetric) ?? SCENARIO_METRICS[0]!;
  const baseValue = brand.current[selectedMetric] as number;

  const changeValue = Math.round(Math.max(metricDef.min, Math.min(metricDef.max, baseValue + sliderValue)));

  const scenario: ScenarioChange = { brandId: brand.id, metric: selectedMetric, newValue: changeValue };

  const impact = useMemo(() => calculateImpact(brand, scenario), [brand, scenario]);

  const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSliderValue(Number(e.target.value));
  }, []);

  const historicalSpec: VisualizationSpec = {
    mark: { type: "line", point: true, strokeWidth: 2 },
    encoding: {
      x: { field: "Quarter", type: "nominal", title: null, axis: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)", tickColor: "transparent", domainColor: "transparent" } },
      y: { field: "PatientShare", type: "quantitative", title: null, axis: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)", gridColor: "var(--color-border)", tickColor: "transparent", domainColor: "transparent" } },
      color: {
        field: "Type", type: "nominal", title: null,
        scale: { domain: ["Actual", "Projected"], range: ["var(--color-brand)", "var(--color-accent-foreground)"] },
        legend: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)" },
      },
    },
    config: { view: { stroke: null } },
  };

  const historicalData = useMemo(() => {
    const hist = brand.history;
    const values = hist.map((h) => ({ Quarter: h.quarter, PatientShare: h.patientSharePct, Type: "Actual" }));
    values.push({ Quarter: "Projected", PatientShare: Math.round(impact.projected.patientSharePct), Type: "Projected" });
    return { values };
  }, [brand, impact]);

  const metricConfig = SCENARIO_METRICS.find((m) => m.key === selectedMetric)!;

  return (
    <div className="space-y-xxl">
      <div>
        <p className="m-0 text-200 font-medium uppercase tracking-[0.12em] text-brand-foreground">
          What-if scenario builder
        </p>
        <p className="m-0 mt-xs text-300 text-muted-foreground">
          Adjust market access levers to model the impact on brand performance.
        </p>
      </div>

      <div className="grid gap-l xl:grid-cols-5">
        <div className="flex flex-col gap-m xl:col-span-2">
          <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
            <p className="m-0 mb-m text-200 font-medium text-card-foreground">Select brand</p>
            <div className="flex flex-wrap gap-xs">
              {ownedBrands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => { setSelectedBrand(b.id); setSliderValue(0); }}
                  className={cn(
                    "rounded-lg border px-m py-s text-200 font-medium transition-colors",
                    selectedBrand === b.id
                      ? "border-brand bg-brand text-primary-foreground"
                      : "border-card-stroke bg-background text-card-foreground hover:bg-accent",
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>

            <p className="m-0 mb-m mt-m text-200 font-medium text-card-foreground">Select lever</p>
            <div className="flex flex-col gap-xs">
              {SCENARIO_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => { setSelectedMetric(m.key); setSliderValue(0); }}
                  className={cn(
                    "rounded-lg border px-m py-xs text-left text-200 transition-colors",
                    selectedMetric === m.key
                      ? "border-brand bg-brand/5 text-card-foreground"
                      : "border-card-stroke bg-background text-muted-foreground hover:bg-accent",
                  )}
                >
                  <span className="font-medium">{m.label}</span>
                  <span className="ml-s text-muted-foreground">
                    Current: {selectedMetric === m.key ? formatMetric(selectedMetric as any, baseValue) : ""}
                  </span>
                </button>
              ))}
            </div>

            <p className="m-0 mb-xs mt-m text-200 font-medium text-card-foreground">
              Adjust {metricConfig.label}
            </p>
            <input
              type="range"
              min={metricConfig.min - baseValue}
              max={metricConfig.max - baseValue}
              value={sliderValue}
              onChange={handleSliderChange}
              className="w-full accent-[var(--color-brand)]"
            />
            <div className="flex items-center justify-between text-200 text-muted-foreground">
              <span>{formatMetric(selectedMetric as any, metricConfig.min)}</span>
              <span className={cn(
                "font-semibold",
                sliderValue !== 0 ? "text-brand" : "text-card-foreground",
              )}>
                {formatMetric(selectedMetric as any, changeValue)}
              </span>
              <span>{formatMetric(selectedMetric as any, metricConfig.max)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
            <p className="m-0 mb-m text-200 font-medium text-card-foreground">Before vs after</p>
            <div className="space-y-m">
              {(["patientSharePct", "livesCoveredPct", "annualRevenueM"] as const).map((k) => {
                const base = brand.current[k];
                const proj = impact.projected[k];
                const diff = proj - base;
                return (
                  <div key={k} className="flex items-center justify-between">
                    <span className="text-200 text-muted-foreground">
                      {k === "patientSharePct" ? "Patient share" : k === "livesCoveredPct" ? "Lives covered" : "Revenue"}
                    </span>
                    <div className="flex items-center gap-m">
                      <span className="text-200 text-muted-foreground line-through">
                        {formatMetric(k as any, base)}
                      </span>
                      <ArrowRight className="icon-size-200 text-muted-foreground" />
                      <span className="text-300 font-semibold text-card-foreground">
                        {formatMetric(k as any, proj)}
                      </span>
                      <DeltaBadge value={diff} suffix={k === "annualRevenueM" ? "M" : "%"} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-m xl:col-span-3">
          <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
            <p className="m-0 mb-m text-200 font-medium text-card-foreground">
              Patient share trajectory — {brand.name}
            </p>
            <div className="h-64 w-full">
              <VegaVisual spec={historicalSpec} data={historicalData} theme={theme} style={{ height: "100%", width: "100%" }} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-m">
            {(["livesCoveredPct", "patientSharePct", "annualRevenueM"] as const).map((k) => {
              const base = brand.current[k];
              const proj = impact.projected[k];
              const diff = proj - base;
              const isFavorable = diff > 0 || (k !== "annualRevenueM" && diff > 0);
              return (
                <div key={k} className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
                  <p className="m-0 text-100 text-muted-foreground">{k === "patientSharePct" ? "Patient share" : k === "livesCoveredPct" ? "Lives covered" : "Revenue"}</p>
                  <p className="m-0 mt-xs font-heading text-hero-700 font-semibold tracking-tight text-card-foreground">
                    {formatMetric(k as any, proj)}
                  </p>
                  <div className="mt-xs">
                    <DeltaBadge value={diff} suffix={k === "annualRevenueM" ? "M" : "%"} />
                    <span className="ml-xs text-100 text-muted-foreground">vs current</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
