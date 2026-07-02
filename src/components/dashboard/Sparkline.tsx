import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useDateRange } from "@/hooks/use-date-range";
import { buildSparklineQuery } from "@/lib/dax-builder";
import { mapTrendTable } from "@/lib/query-result-utils";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";

interface SparklineProps {
  connection: string;
  dimension: ModelColumn;
  measure: ModelMeasure;
}

export function Sparkline({ connection, dimension, measure }: SparklineProps) {
  const theme = useCssTheme();
  const { range } = useDateRange();

  const query = useMemo(
    () => buildSparklineQuery(dimension, measure, 12, range),
    [dimension, measure, range],
  );

  const { data } = useSemanticModelQuery({ connection, query });

  const dataTable =
    data?.status === "success"
      ? mapTrendTable(data.table, dimension, measure)
      : undefined;

  if (!dataTable) return null;

  const spec = {
    mark: {
      type: "area" as const,
      line: { color: "var(--color-brand-foreground)", strokeWidth: 1.5 },
      color: { gradient: "vertical" as const, stops: [
        { offset: 0, color: "var(--color-brand)" },
        { offset: 1, color: "transparent" },
      ]},
      opacity: 0.7,
    },
    encoding: {
      x: {
        field: "Period",
        type: "nominal" as const,
        axis: null,
        scale: { padding: 0 },
      },
      y: {
        field: "Value",
        type: "quantitative" as const,
        axis: null,
      },
    },
    config: {
      view: { stroke: null },
    },
  };

  return (
    <div className="h-full w-full">
      <VegaVisual spec={spec} data={dataTable} theme={theme} actions={false} />
    </div>
  );
}
