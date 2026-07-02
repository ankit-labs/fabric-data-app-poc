import { useMemo, useState } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useDateRange } from "@/hooks/use-date-range";
import { useFilters } from "@/hooks/use-filters";
import { buildTrendQuery } from "@/lib/dax-builder";
import { mapTrendTable } from "@/lib/query-result-utils";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";
import { ChartCard } from "./ChartCard";

function displayLabel(column: ModelColumn): string {
  if (column.name.includes("condition_start")) return "Condition Start Date";
  if (column.name.includes("procedure_date")) return "Procedure Date";
  if (column.name.includes("visit_start")) return "Visit Date";
  if (column.name.includes("year_of_birth")) return "Birth Year";
  if (column.name.includes("gender")) return "Gender";
  if (column.name.includes("condition_source")) return "Condition";
  if (column.name.includes("procedure_source")) return "Procedure";
  if (column.name.includes("visit_source")) return "Visit Type";
  if (column.name.includes("person_id")) return "Person ID";
  return column.name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

interface TrendChartProps {
  connection: string;
  dimension: ModelColumn;
  measure: ModelMeasure;
}

export function TrendChart({ connection, dimension, measure }: TrendChartProps) {
  const theme = useCssTheme();
  const { range } = useDateRange();
  const { activeFilters } = useFilters();
  const [drillDepth, setDrillDepth] = useState<"month" | "day">("month");
  const [expanded, setExpanded] = useState(false);

  const query = useMemo(
    () => buildTrendQuery(dimension, measure, expanded ? 60 : 24, range, activeFilters),
    [dimension, measure, range, expanded, activeFilters],
  );

  const { data, isLoading, error } = useSemanticModelQuery({ connection, query });

  const chartData = data?.status === "success"
    ? mapTrendTable(data.table, dimension, measure)
    : undefined;

  const spec: VisualizationSpec = {
    mark: {
      type: "area",
      line: { strokeWidth: 2, point: { size: 40 } },
      color: {
        gradient: "vertical",
        stops: [
          { offset: 0, color: "var(--color-primary)" },
          { offset: 1, color: "transparent" },
        ],
      },
    },
    encoding: {
      x: {
        field: "Period",
        type: "nominal",
        title: null,
        axis: {
          labelAngle: -35,
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          tickColor: "var(--color-border)",
          labelLimit: 120,
          labelOverlap: "parity",
        },
        scale: { padding: 8 },
      },
      y: {
        field: "Value",
        type: "quantitative",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          labelLimit: 80,
        },
      },
    },
    config: {
      view: { stroke: null },
      axis: { domainColor: "var(--color-border)" },
    },
    width: "container" as unknown as number,
    autosize: { type: "fit" as const, contains: "padding" as const },
  };

  return (
    <ChartCard
      title={measure.name}
      subtitle={`Trend by ${displayLabel(dimension)}`}
      className="xl:col-span-3"
      expandable
      expanded={expanded}
      onToggle={() => setExpanded(!expanded)}
      info="Monthly trend of the selected metric. Click expand to see more periods."
    >
      <div className="flex h-full flex-col">
        {isLoading ? (
          <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">
            Loading trend...
          </div>
        ) : error ? (
          <div className="text-sm text-destructive">{error.message}</div>
        ) : chartData ? (
          <div className="min-h-0 flex-1" style={{ height: 300 }}>
            <VegaVisual
              spec={spec}
              data={chartData}
              theme={theme}
              style={{ height: "100%", width: "100%" }}
            />
          </div>
        ) : (
          <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">
            No trend data available.
          </div>
        )}
      </div>
    </ChartCard>
  );
}
