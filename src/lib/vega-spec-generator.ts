import type { VisualizationSpec } from "@microsoft/fabric-visuals";

interface ChartField {
  field: string;
  displayName: string;
  type: "nominal" | "quantitative" | "temporal";
}

interface ChartConfig {
  chartType: string;
  x?: ChartField;
  y?: ChartField;
  color?: ChartField;
  size?: ChartField;
  topN?: number;
}

export function generateSpec(config: ChartConfig): VisualizationSpec {
  switch (config.chartType) {
    case "Bar Chart":
      return buildBarSpec(config);
    case "Line Chart":
      return buildLineSpec(config);
    case "Area Chart":
      return buildAreaSpec(config);
    case "Scatter Plot":
      return buildScatterSpec(config);
    case "Donut Chart":
    case "Pie Chart":
      return buildDonutSpec(config);
    default:
      return buildBarSpec(config);
  }
}

function buildBarSpec(config: ChartConfig): VisualizationSpec {
  const spec: VisualizationSpec = {
    mark: { type: "bar", cornerRadiusEnd: 4 },
    encoding: {
      x: {
        field: config.x?.field ?? "Category",
        type: (config.x?.type ?? "nominal") as "nominal",
        sort: "-y",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          tickColor: "transparent",
          domainColor: "transparent",
        },
      },
      y: {
        field: config.y?.field ?? "Value",
        type: (config.y?.type ?? "quantitative") as "quantitative",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          domainColor: "transparent",
        },
      },
      ...(config.color
        ? {
            color: {
              field: config.color.field,
              type: config.color.type as "nominal",
              legend: null,
            },
          }
        : {}),
    },
    config: { view: { stroke: null } },
  };

  return spec;
}

function buildLineSpec(config: ChartConfig): VisualizationSpec {
  return {
    mark: {
      type: "line",
      point: true,
      strokeWidth: 2,
    },
    encoding: {
      x: {
        field: config.x?.field ?? "Period",
        type: (config.x?.type ?? "nominal") as "nominal",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          tickColor: "var(--color-border)",
          domainColor: "var(--color-border)",
        },
      },
      y: {
        field: config.y?.field ?? "Value",
        type: (config.y?.type ?? "quantitative") as "quantitative",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          domainColor: "transparent",
        },
      },
      ...(config.color
        ? {
            color: {
              field: config.color.field,
              type: config.color.type as "nominal",
            },
          }
        : {}),
    },
    config: { view: { stroke: null } },
  };
}

function buildAreaSpec(config: ChartConfig): VisualizationSpec {
  return {
    mark: {
      type: "area",
      line: { strokeWidth: 2 },
      color: {
        gradient: "vertical",
        stops: [
          { offset: 0, color: "var(--color-brand-foreground)" },
          { offset: 1, color: "transparent" },
        ],
      },
    },
    encoding: {
      x: {
        field: config.x?.field ?? "Period",
        type: (config.x?.type ?? "nominal") as "nominal",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          tickColor: "var(--color-border)",
          domainColor: "var(--color-border)",
        },
        scale: { padding: 8 },
      },
      y: {
        field: config.y?.field ?? "Value",
        type: (config.y?.type ?? "quantitative") as "quantitative",
        title: null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          domainColor: "transparent",
        },
      },
    },
    config: { view: { stroke: null } },
  };
}

function buildScatterSpec(config: ChartConfig): VisualizationSpec {
  return {
    mark: {
      type: "point",
      filled: true,
      opacity: 0.7,
    },
    encoding: {
      x: {
        field: config.x?.field ?? "X",
        type: (config.x?.type ?? "quantitative") as "quantitative",
        title: config.x?.displayName ?? null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          domainColor: "var(--color-border)",
        },
      },
      y: {
        field: config.y?.field ?? "Y",
        type: (config.y?.type ?? "quantitative") as "quantitative",
        title: config.y?.displayName ?? null,
        axis: {
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
          gridColor: "var(--color-border)",
          tickColor: "transparent",
          domainColor: "transparent",
        },
      },
      ...(config.color
        ? {
            color: {
              field: config.color.field,
              type: config.color.type as "nominal",
              legend: null,
            },
          }
        : {}),
      ...(config.size
        ? {
            size: {
              field: config.size.field,
              type: config.size.type as "quantitative",
              legend: null,
            },
          }
        : {}),
    },
    config: { view: { stroke: null } },
  };
}

function buildDonutSpec(config: ChartConfig): VisualizationSpec {
  return {
    mark: {
      type: "arc",
      innerRadius: 45,
      outerRadius: 70,
    },
    encoding: {
      theta: {
        field: config.y?.field ?? "Value",
        type: "quantitative" as const,
      },
      color: {
        field: config.x?.field ?? "Category",
        type: "nominal" as const,
        legend: {
          title: null,
          labelFontSize: 11,
          labelColor: "var(--color-muted-foreground)",
        },
      },
    },
    config: { view: { stroke: null } },
  };
}
