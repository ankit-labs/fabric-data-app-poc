import { useMemo, useCallback, useState } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import type { DataTable } from "@microsoft/fabric-visuals-core";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useDateRange } from "@/hooks/use-date-range";
import { useFilters } from "@/hooks/use-filters";
import { buildBreakdownQuery } from "@/lib/dax-builder";
import { colorScaleForCategories, mapBreakdownTable } from "@/lib/query-result-utils";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";
import { extractSnomedDisplayName, simplifyConditionName, classifyDisease } from "@/lib/omop-utils";
import { ChartCard } from "./ChartCard";

function displayLabel(column: ModelColumn): string {
  if (column.name.includes("condition_start")) return "Condition Start Date";
  if (column.name.includes("procedure_date")) return "Procedure Date";
  if (column.name.includes("visit_start")) return "Visit Date";
  if (column.name.includes("year_of_birth")) return "Birth Year";
  if (column.name.includes("gender")) return "Gender";
  if (column.name.includes("condition_source")) return "Condition";
  if (column.name.includes("procedure_source")) return "Procedure Type";
  if (column.name.includes("visit_source")) return "Visit Type";
  if (column.name.includes("person_id")) return "Person ID";
  return column.name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

interface BreakdownChartProps {
  connection: string;
  dimension: ModelColumn;
  measure: ModelMeasure;
}

export function BreakdownChart({ connection, dimension, measure }: BreakdownChartProps) {
  const theme = useCssTheme();
  const { range } = useDateRange();
  const { activeFilters } = useFilters();
  const [topN, setTopN] = useState(10);

  const query = useMemo(
    () => buildBreakdownQuery(dimension, measure, topN, range, activeFilters),
    [dimension, measure, topN, range, activeFilters],
  );

  const { data, isLoading, error } = useSemanticModelQuery({ connection, query });

  const chartData = useMemo(() => {
    if (data?.status !== "success") return undefined;
    const dt = mapBreakdownTable(data.table, dimension, measure);
    const isSourceColumn =
      dimension.name.includes("condition_source") ||
      dimension.name.includes("procedure_source");

    if (!isSourceColumn) return dt;

    const filterId = dimension.name.includes("condition_source") ? "conditionCategory" : "procedureType";
    const categoryFilter = activeFilters.find((f) => f.id === filterId);
    const allowedCategories = categoryFilter?.values ?? [];
    const hasCategoryFilter = allowedCategories.length > 0;

    const rows = dt.rows.map((row) => {
      const raw = String(row[0] ?? "");
      return [simplifyConditionName(extractSnomedDisplayName(raw)), ...row.slice(1)] as DataTable["rows"][number];
    });

    const filtered = hasCategoryFilter
      ? rows.filter(([label]) => {
          const group = classifyDisease(String(label));
          return allowedCategories.includes(group.label);
        })
      : rows;

    return { ...dt, rows: filtered };
  }, [data, dimension, measure, activeFilters]);

  const spec = useMemo((): VisualizationSpec => {
    const base: VisualizationSpec = {
      mark: {
        type: "bar",
        cornerRadiusEnd: 4,
        cursor: "pointer",
      },
      encoding: {
        y: {
          field: "Category",
          type: "nominal",
          sort: "-x",
          title: null,
          axis: {
            labelFontSize: 11,
            labelColor: "var(--color-muted-foreground)",
            tickColor: "transparent",
            domainColor: "transparent",
            labelPadding: 8,
            labelLimit: 180,
          },
        },
        x: {
          field: "Value",
          type: "quantitative",
          title: null,
          axis: {
            labelFontSize: 11,
            labelColor: "var(--color-muted-foreground)",
            gridColor: "var(--color-border)",
            tickColor: "transparent",
            domainColor: "transparent",
            labelLimit: 80,
          },
        },
        color: {
          field: "Category",
          type: "nominal",
          legend: null,
        },
        tooltip: [
          { field: "Category", type: "nominal", title: displayLabel(dimension) },
          { field: "Value", type: "quantitative", title: measure.name },
        ],
      },
      config: {
        view: { stroke: null },
      },
      width: "container" as unknown as number,
      autosize: { type: "fit" as const, contains: "padding" as const },
    };

    if (!chartData) return base;

    const isDark = document.documentElement.classList.contains("dark");
    const categories = chartData.rows.map((row) => String(row[0] ?? ""));
    const colorScale = colorScaleForCategories(categories, isDark);

    const encoding = base.encoding as Record<string, Record<string, unknown>>;
    if (encoding.color) {
      encoding.color.scale = colorScale;
    }

    return base;
  }, [chartData, dimension, measure]);

  return (
    <ChartCard
      title={measure.name}
      subtitle={`Top ${topN} ${displayLabel(dimension)}`}
      className="xl:col-span-2"
      info="Breakdown by category. Hover for details, click to drill through."
    >
      {isLoading ? (
        <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">
          Loading breakdown...
        </div>
      ) : error ? (
        <div className="text-sm text-destructive">{error.message}</div>
      ) : chartData ? (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-end gap-xs px-m pb-s">
            <span className="text-100 text-muted-foreground">Show:</span>
            {[5, 10, 15].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTopN(n)}
                className={`rounded-md px-s py-xxs text-100 font-medium transition-colors ${
                  topN === n
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                }`}
              >
                Top {n}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1" style={{ height: 260 }}>
            <VegaVisual
              spec={spec}
              data={chartData}
              theme={theme}
              style={{ height: "100%", width: "100%" }}
            />
          </div>
        </div>
      ) : (
        <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">
          No breakdown data available.
        </div>
      )}
    </ChartCard>
  );
}
