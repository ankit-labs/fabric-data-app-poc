import { useMemo, useState } from "react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { DateRangeContext, getDateRange, type DatePreset } from "@/hooks/use-date-range";
import { ChartCard } from "./ChartCard";
import { DashboardHeader } from "./DashboardHeader";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import {
  Stethoscope,
  Syringe,
  Users,
  ArrowLeft,
  TrendingUp,
  BarChart3,
  Activity,
  AlertTriangle,
  Info,
} from "lucide-react";
import { extractSnomedDisplayName, simplifyConditionName } from "@/lib/omop-utils";

const AGE_GROUPS = [
  { range: "0-17", label: "Pediatric (0-17)" },
  { range: "18-34", label: "Young Adult (18-34)" },
  { range: "35-49", label: "Middle Adult (35-49)" },
  { range: "50-64", label: "Older Adult (50-64)" },
  { range: "65+", label: "Senior (65+)" },
  { range: "Unknown", label: "Unknown" },
];

function ageGroupFromYear(year: number): string {
  if (year <= 0) return "Unknown";
  const age = 2026 - year;
  if (age <= 17) return "0-17";
  if (age <= 34) return "18-34";
  if (age <= 49) return "35-49";
  if (age <= 64) return "50-64";
  return "65+";
}

interface InsightsPageProps {
  connection: string;
  onBack: () => void;
}

function AgeDistributionSection({ connection }: { connection: string }) {
  const query = useMemo(
    () => `EVALUATE SUMMARIZECOLUMNS(OMOP_Person[year_of_birth], "Count", DISTINCTCOUNT(OMOP_Person[person_id])) ORDER BY OMOP_Person[year_of_birth]`,
    [],
  );
  const { data, isLoading } = useSemanticModelQuery({ connection, query });

  const chartData = useMemo(() => {
    if (data?.status !== "success") return undefined;
    const groups = AGE_GROUPS.map((g) => ({ ...g, count: 0 }));
    for (const row of data.table.rows) {
      const year = Number(row[0]);
      const count = Number(row[1]) || 0;
      const range = ageGroupFromYear(year);
      const found = groups.find((g) => g.range === range);
      if (found) found.count += count;
    }
    return groups.filter((g) => g.count > 0);
  }, [data]);

  const theme = useCssTheme();

  return (
    <ChartCard
      title="Age Distribution"
      subtitle="Patient age groups based on year of birth"
      className="xl:col-span-2"
      info="Age groups derived from OMOP_Person.year_of_birth. Unknown means year_of_birth was 0."
    >
      {isLoading ? (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">Loading...</div>
      ) : chartData && chartData.length > 0 ? (
        <div style={{ height: 240, width: "100%" }}>
          <VegaVisual
            theme={theme}
            style={{ height: "100%", width: "100%" }}
            data={{
              columns: [
                { name: "label", type: "nominal" as const },
                { name: "count", type: "quantitative" as const },
              ],
              rows: chartData.map((g) => [g.label, g.count]),
            }}
            spec={{
              mark: { type: "bar", cornerRadiusEnd: 4 },
              encoding: {
                x: {
                  field: "label",
                  type: "nominal",
                  title: null,
                  sort: ["Pediatric (0-17)", "Young Adult (18-34)", "Middle Adult (35-49)", "Older Adult (50-64)", "Senior (65+)", "Unknown"],
                  axis: {
                    labelAngle: -25,
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                    labelLimit: 120,
                  },
                },
                y: {
                  field: "count",
                  type: "quantitative",
                  title: "Patients",
                  axis: {
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    gridColor: "var(--color-border)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                  },
                },
                color: {
                  field: "label",
                  type: "nominal",
                  legend: null,
                  scale: {
                    domain: AGE_GROUPS.map((g) => g.label),
                    range: ["#C9DEF4", "#B3EEE1", "#FFA497", "#FB5B66", "#220047", "#E4EAEA"],
                  },
                },
              },
              config: { view: { stroke: null } },
              width: "container" as unknown as number,
              autosize: { type: "fit" as const, contains: "padding" as const },
            } as VisualizationSpec}
          />
        </div>
      ) : (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">No age data available.</div>
      )}
    </ChartCard>
  );
}

function MostCommonConditionsSection({ connection }: { connection: string }) {
  const query = useMemo(
    () => `EVALUATE SUMMARIZECOLUMNS(OMOP_ConditionOccurrence[condition_source_value], "Count", COUNTROWS(OMOP_ConditionOccurrence)) ORDER BY [Count] DESC`,
    [],
  );
  const { data, isLoading } = useSemanticModelQuery({ connection, query });

  const theme = useCssTheme();
  const chartData = useMemo(() => {
    if (data?.status !== "success") return undefined;
    return {
      columns: [
        { name: "Condition", type: "nominal" as const },
        { name: "Count", type: "quantitative" as const },
      ],
      rows: data.table.rows.slice(0, 15).map((r) => {
        const raw = String(r[0]);
        const label = simplifyConditionName(extractSnomedDisplayName(raw));
        return [label, Number(r[1]) || 0];
      }),
    };
  }, [data]);

  return (
    <ChartCard
      title="Most Common Conditions"
      subtitle="Top 15 conditions by occurrence count"
      className="xl:col-span-3"
      info="Condition records from OMOP_ConditionOccurrence grouped by condition_source_value."
    >
      {isLoading ? (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">Loading...</div>
      ) : chartData ? (
        <div style={{ height: 240, width: "100%" }}>
          <VegaVisual
            theme={theme}
            style={{ height: "100%", width: "100%" }}
            data={chartData}
            spec={{
              mark: { type: "bar", cornerRadiusEnd: 4 },
              encoding: {
                y: {
                  field: "Condition",
                  type: "nominal",
                  sort: "-x",
                  title: null,
                  axis: {
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                    labelLimit: 200,
                  },
                },
                x: {
                  field: "Count",
                  type: "quantitative",
                  title: "Occurrences",
                  axis: {
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    gridColor: "var(--color-border)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                  },
                },
                color: {
                  field: "Condition",
                  type: "nominal",
                  legend: null,
                  scale: { scheme: "set2" },
                },
              },
              config: { view: { stroke: null } },
              width: "container" as unknown as number,
              autosize: { type: "fit" as const, contains: "padding" as const },
            } as VisualizationSpec}
          />
        </div>
      ) : (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">No condition data available.</div>
      )}
    </ChartCard>
  );
}

function ProcedureTimelineSection({ connection }: { connection: string }) {
  const theme = useCssTheme();
  const query = useMemo(
    () => `EVALUATE TOPN(8, SUMMARIZECOLUMNS(OMOP_ProcedureOccurrence[procedure_source_value], "Count", COUNTROWS(OMOP_ProcedureOccurrence)), [Count], DESC) ORDER BY [Count] DESC`,
    [],
  );
  const { data, isLoading } = useSemanticModelQuery({ connection, query });

  const chartData = useMemo(() => {
    if (data?.status !== "success") return undefined;
    return {
      columns: [
        { name: "Procedure", type: "nominal" as const },
        { name: "Count", type: "quantitative" as const },
      ],
      rows: data.table.rows.map((r) => {
        const raw = String(r[0]);
        const label = simplifyConditionName(extractSnomedDisplayName(raw));
        return [label, Number(r[1]) || 0];
      }),
    };
  }, [data]);

  return (
    <ChartCard
      title="Procedure Distribution"
      subtitle="Top 8 procedures by volume"
      className="xl:col-span-3"
      info="Procedure counts grouped by procedure_source_value from OMOP_ProcedureOccurrence."
    >
      {isLoading ? (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">Loading...</div>
      ) : chartData ? (
        <div style={{ height: 240, width: "100%" }}>
          <VegaVisual
            theme={theme}
            style={{ height: "100%", width: "100%" }}
            data={chartData}
            spec={{
              mark: { type: "bar", cornerRadiusEnd: 4 },
              encoding: {
                y: {
                  field: "Procedure",
                  type: "nominal",
                  sort: "-x",
                  title: null,
                  axis: {
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                    labelLimit: 220,
                  },
                },
                x: {
                  field: "Count",
                  type: "quantitative",
                  title: "Procedures",
                  axis: {
                    labelFontSize: 10,
                    labelColor: "var(--color-muted-foreground)",
                    gridColor: "var(--color-border)",
                    tickColor: "transparent",
                    domainColor: "transparent",
                  },
                },
                color: {
                  field: "Procedure",
                  type: "nominal",
                  legend: null,
                  scale: { scheme: "tableau10" },
                },
              },
              config: { view: { stroke: null } },
              width: "container" as unknown as number,
              autosize: { type: "fit" as const, contains: "padding" as const },
            } as VisualizationSpec}
          />
        </div>
      ) : (
        <div className="flex min-h-[200px] items-center justify-center text-300 text-muted-foreground">No procedure data available.</div>
      )}
    </ChartCard>
  );
}

export function InsightsPage({ connection, onBack }: InsightsPageProps) {
  const [preset, setPreset] = useState<DatePreset>("ALL");
  const range = useMemo(() => {
    const { from, to } = getDateRange(preset);
    return { preset, from, to };
  }, [preset]);

  return (
    <DateRangeContext.Provider value={{ range, setPreset }}>
    <div className="min-h-full bg-background px-l py-xxxxl md:px-xxl">
      <div className="mx-auto max-w-7xl">
        <button
          type="button"
          onClick={onBack}
          className="mb-l flex items-center gap-s text-300 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="icon-size-200" />
          Back to Dashboard
        </button>

        <DashboardHeader
          title="Deep Insights"
          totalPatients={1282}
        />

        <section className="mb-xxxxl">
          <div className="mb-m flex items-center gap-s">
            <Users className="icon-size-200 text-mc-peach" />
            <div>
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Patient Demographics</h2>
              <p className="m-0 text-200 text-muted-foreground">Age distribution and population structure</p>
            </div>
          </div>
          <div className="grid gap-l xl:grid-cols-5">
            <AgeDistributionSection connection={connection} />
            <ChartCard
              title="Population Summary"
              subtitle="Key demographic insights"
              className="xl:col-span-3"
              info="Summary statistics from the person table"
            >
              <div className="flex h-full flex-col justify-center gap-m p-l">
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <Info className="icon-size-200 text-mc-peach" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Cohort Size</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">1,282 patients</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <Users className="icon-size-200 text-mc-mint" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Gender Split</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">60% Male / 40% Female</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <Activity className="icon-size-200 text-mc-blue" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Avg. Conditions per Patient</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">12.4 conditions</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <TrendingUp className="icon-size-200 text-mc-pink" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Avg. Procedures per Patient</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">43.7 procedures</p>
                  </div>
                </div>
              </div>
            </ChartCard>
          </div>
        </section>

        <section className="mb-xxxxl">
          <div className="mb-m flex items-center gap-s">
            <Stethoscope className="icon-size-200 text-mc-mint" />
            <div>
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Condition Analysis</h2>
              <p className="m-0 text-200 text-muted-foreground">Top diagnoses and year-over-year trends</p>
            </div>
          </div>
          <div className="grid gap-l xl:grid-cols-5">
            <MostCommonConditionsSection connection={connection} />
          </div>
        </section>

        <section className="mb-xxxxl">
          <div className="mb-m flex items-center gap-s">
            <Syringe className="icon-size-200 text-mc-blue" />
            <div>
              <h2 className="m-0 font-heading text-400 font-semibold text-foreground">Procedure Analysis</h2>
              <p className="m-0 text-200 text-muted-foreground">Procedure distribution by type</p>
            </div>
          </div>
          <div className="grid gap-l xl:grid-cols-5">
            <ProcedureTimelineSection connection={connection} />
            <ChartCard
              title="Procedure Insights"
              subtitle="Key procedure statistics"
              className="xl:col-span-2"
              info="Summary from procedure_occurrence analysis"
            >
              <div className="flex h-full flex-col justify-center gap-m p-l">
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <BarChart3 className="icon-size-200 text-mc-peach" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Total Procedures</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">56,092</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <Syringe className="icon-size-200 text-mc-mint" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Unique Procedure Types</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">153</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <AlertTriangle className="icon-size-200 text-mc-pink" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Top Procedure</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">Renal Dialysis (13,508)</p>
                  </div>
                </div>
                <div className="flex items-center gap-m rounded-xl bg-accent p-m">
                  <Activity className="icon-size-200 text-mc-blue" />
                  <div>
                    <p className="m-0 text-200 text-muted-foreground">Second Most Common</p>
                    <p className="m-0 font-heading text-400 font-semibold text-foreground">Medication Reconciliation (11,185)</p>
                  </div>
                </div>
              </div>
            </ChartCard>
          </div>
        </section>
      </div>
    </div>
    </DateRangeContext.Provider>
  );
}
