import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { DataGrid } from "@microsoft/fabric-datagrid";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import {
  buildKpiQuery,
  buildTrendQuery,
  buildBreakdownQuery,
  buildDetailQuery,
  buildScatterQuery,
} from "@/lib/dax-builder";
import {
  mapScalarValue,
  mapTrendTable,
  mapBreakdownTable,
  mapDetailTable,
  mapScatterTable,
  colorScaleForCategories,
} from "@/lib/query-result-utils";
import {
  defaultFormatForMeasure,
  type ModelMeasure,
} from "@/lib/schema-utils";
import { generateSpec } from "@/lib/vega-spec-generator";
import type { ParsedIntent } from "@/lib/chat-intent";

function formatValue(value: number | string | null, format: string): string {
  if (value == null || value === "") return "\u2014";
  if (typeof value === "string") return value;
  if (format.includes("%")) {
    return new Intl.NumberFormat(undefined, {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(value);
  }
  if (format.includes("$")) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(value);
  }
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: format.includes(".") ? 2 : 0,
  }).format(value);
}

interface ChatVisualResultProps {
  intent: ParsedIntent;
  connection: string;
}

export function ChatVisualResult({ intent, connection }: ChatVisualResultProps) {
  const theme = useCssTheme();

  const query = useMemo(() => {
    const measure = intent.measures[0];
    if (!measure) return "";

    switch (intent.type) {
      case "kpi":
        return buildKpiQuery(measure);
      case "trend":
        return intent.dimension
          ? buildTrendQuery(intent.dimension, measure, intent.topN)
          : "";
      case "breakdown":
        return intent.dimension
          ? buildBreakdownQuery(intent.dimension, measure, intent.topN)
          : "";
      case "detail":
        return intent.dimension
          ? buildDetailQuery(intent.dimension, intent.measures, intent.topN)
          : "";
      case "scatter":
        return intent.dimension && intent.dimension2
          ? buildScatterQuery(intent.measures[0], intent.measures[1] ?? intent.measures[0], intent.dimension2, intent.topN)
          : "";
      case "custom":
        return intent.dimension
          ? buildBreakdownQuery(intent.dimension, measure, intent.topN)
          : "";
      default:
        return buildKpiQuery(measure);
    }
  }, [intent]);

  const { data, isLoading, error } = useSemanticModelQuery({
    connection,
    query,
  });

  if (isLoading) {
    return (
      <div className="flex h-32 items-center justify-center text-200 text-muted-foreground">
        <span className="flex items-center gap-xs">
          <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:0ms]" />
          <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms]" />
          <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms]" />
          Querying data...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-m text-200 text-destructive">
        {error.message}
      </div>
    );
  }

  if (data?.status !== "success") {
    return (
      <div className="text-200 text-muted-foreground">No data returned.</div>
    );
  }

  const measure = intent.measures[0];
  if (!measure) return null;

  switch (intent.type) {
    case "kpi": {
      const value = mapScalarValue(data.table);
      const fmt = defaultFormatForMeasure(measure);
      return (
        <div className="flex flex-col gap-xxs">
          <span className="text-200 text-muted-foreground">{measure.name}</span>
          <span className="font-heading text-hero-800 font-semibold tracking-tight text-card-foreground">
            {formatValue(value, fmt)}
          </span>
        </div>
      );
    }

    case "trend": {
      if (!intent.dimension) return <div className="text-200 text-muted-foreground">No date dimension found.</div>;
      const dataTable = mapTrendTable(data.table, intent.dimension, measure);
      const spec: VisualizationSpec = {
        mark: {
          type: "area",
          line: { strokeWidth: 2, point: { size: 30 } },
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
              labelFontSize: 10,
              labelColor: "var(--color-muted-foreground)",
              tickColor: "transparent",
              domainColor: "transparent",
              labelLimit: 80,
              labelOverlap: "parity",
              labelAngle: -30,
            },
          },
          y: {
            field: "Value",
            type: "quantitative",
            title: null,
            axis: {
              labelFontSize: 10,
              labelColor: "var(--color-muted-foreground)",
              gridColor: "var(--color-border)",
              tickColor: "transparent",
              domainColor: "transparent",
            },
          },
        },
        config: { view: { stroke: null } },
        width: "container" as unknown as number,
        autosize: { type: "fit" as const, contains: "padding" as const },
      };
      return (
        <div style={{ height: 180, width: "100%" }}>
          <VegaVisual spec={spec} data={dataTable} theme={theme} style={{ height: "100%", width: "100%" }} />
        </div>
      );
    }

    case "breakdown": {
      if (!intent.dimension) return null;
      const dataTable = mapBreakdownTable(data.table, intent.dimension, measure);
      const categories = dataTable.rows.map((r) => String(r[0] ?? ""));
      const isDark = document.documentElement.classList.contains("dark");
      const scale = colorScaleForCategories(categories, isDark);

      const spec: VisualizationSpec = {
        mark: { type: "bar", cornerRadiusEnd: 4 },
        encoding: {
          y: {
            field: "Category",
            type: "nominal",
            sort: "-x",
            title: null,
            axis: {
              labelFontSize: 10,
              labelColor: "var(--color-muted-foreground)",
              tickColor: "transparent",
              domainColor: "transparent",
              labelPadding: 4,
              labelLimit: 120,
            },
          },
          x: {
            field: "Value",
            type: "quantitative",
            title: null,
            axis: {
              labelFontSize: 10,
              labelColor: "var(--color-muted-foreground)",
              gridColor: "var(--color-border)",
              tickColor: "transparent",
              domainColor: "transparent",
            },
          },
          color: {
            field: "Category",
            type: "nominal",
            legend: null,
            scale,
          },
        },
        config: { view: { stroke: null } },
        width: "container" as unknown as number,
        autosize: { type: "fit" as const, contains: "padding" as const },
      };

      return (
        <div style={{ height: 200, width: "100%" }}>
          <VegaVisual spec={spec} data={dataTable} theme={theme} style={{ height: "100%", width: "100%" }} />
        </div>
      );
    }

    case "detail": {
      if (!intent.dimension) return null;
      const dataTable = mapDetailTable(data.table, intent.dimension, intent.measures);
      return (
        <div className="max-h-48 overflow-auto rounded-lg border border-card-stroke">
          <DataGrid data={dataTable} theme={theme} />
        </div>
      );
    }

    case "scatter": {
      if (!intent.dimension || !intent.dimension2) return null;
      const xMeasure = intent.measures[0];
      const yMeasure = intent.measures[1] ?? intent.measures[0];
      const dataTable = mapScatterTable(data.table, xMeasure, yMeasure, intent.dimension2);

      const spec = generateSpec({
        chartType: "Scatter Plot",
        x: { field: "X", displayName: xMeasure.name, type: "quantitative" },
        y: { field: "Y", displayName: yMeasure.name, type: "quantitative" },
        color: { field: "Category", displayName: intent.dimension2.name, type: "nominal" },
      });

      return (
        <div style={{ height: 200, width: "100%" }}>
          <VegaVisual spec={spec} data={dataTable} theme={theme} style={{ height: "100%", width: "100%" }} />
        </div>
      );
    }

    case "custom": {
      if (!intent.dimension || !intent.chartType) return null;
      const dataTable = mapBreakdownTable(data.table, intent.dimension, measure);

      const spec = generateSpec({
        chartType: intent.chartType,
        x: { field: "Category", displayName: intent.dimension.name, type: "nominal" },
        y: { field: "Value", displayName: measure.name, type: "quantitative" },
        color: { field: "Category", displayName: intent.dimension.name, type: "nominal" },
      });

      return (
        <div style={{ height: 200, width: "100%" }}>
          <div className="mb-xs text-200 font-medium text-muted-foreground">
            {intent.chartType}
          </div>
          <VegaVisual spec={spec} data={dataTable} theme={theme} style={{ height: "100%", width: "100%" }} />
        </div>
      );
    }

    default:
      return null;
  }
}
