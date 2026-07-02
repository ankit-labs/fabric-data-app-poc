import type { QueryTable } from "@microsoft/fabric-app-data";
import type { DataTable } from "@microsoft/fabric-visuals-core";
import { toDataTable } from "@/lib/to-data-table";
import type { ColumnMetadataMap } from "@/lib/to-data-table";
import { defaultFormatForMeasure, type ModelColumn, type ModelMeasure } from "@/lib/schema-utils";

export function mapScalarValue(table: QueryTable): number | string | null {
  const row = table.rows[0];
  if (!row) return null;
  return row[0] as number | string | null;
}

export function mapTrendTable(
  table: QueryTable,
  dimension: ModelColumn,
  measure: ModelMeasure,
): DataTable {
  const dimKey = table.columns[0]?.name ?? "Dimension";
  const valKey = table.columns[1]?.name ?? "Value";

  const metadata: ColumnMetadataMap = {
    [dimKey]: { name: "Period", displayName: dimension.name },
    [valKey]: {
      name: "Value",
      displayName: measure.name,
      format: defaultFormatForMeasure(measure),
    },
  };

  return toDataTable(table, metadata);
}

export function mapBreakdownTable(
  table: QueryTable,
  dimension: ModelColumn,
  measure: ModelMeasure,
): DataTable {
  const dimKey = table.columns[0]?.name ?? "Dimension";
  const valKey = table.columns[1]?.name ?? "Value";

  const metadata: ColumnMetadataMap = {
    [dimKey]: { name: "Category", displayName: dimension.name },
    [valKey]: {
      name: "Value",
      displayName: measure.name,
      format: defaultFormatForMeasure(measure),
    },
  };

  return toDataTable(table, metadata);
}

export function mapDetailTable(
  table: QueryTable,
  dimension: ModelColumn,
  measures: ModelMeasure[],
): DataTable {
  const metadata: ColumnMetadataMap = {};
  const dimKey = table.columns[0]?.name;
  if (dimKey) {
    metadata[dimKey] = { name: "Dimension", displayName: dimension.name };
  }

  measures.forEach((measure, index) => {
    const key = table.columns[index + 1]?.name;
    if (!key) return;
    metadata[key] = {
      name: `M${index + 1}`,
      displayName: measure.name,
      format: defaultFormatForMeasure(measure),
    };
  });

  return toDataTable(table, metadata);
}

export function mapScatterTable(
  table: QueryTable,
  xMeasure: ModelMeasure,
  yMeasure: ModelMeasure,
  dimension: ModelColumn,
  prefix = "Item",
): DataTable {
  const metadata: ColumnMetadataMap = {};

  const dimKey = table.columns[0]?.name;
  if (dimKey) {
    metadata[dimKey] = { name: "Category", displayName: prefix };
  }

  const xKey = table.columns[1]?.name;
  if (xKey) {
    metadata[xKey] = {
      name: "X",
      displayName: xMeasure.name,
      format: defaultFormatForMeasure(xMeasure),
    };
  }

  const yKey = table.columns[2]?.name;
  if (yKey) {
    metadata[yKey] = {
      name: "Y",
      displayName: yMeasure.name,
      format: defaultFormatForMeasure(yMeasure),
    };
  }

  return toDataTable(table, metadata);
}

export const CHART_COLORS = [
  "#220047",
  "#FFA497",
  "#478BDB",
  "#2ECDAA",
  "#FB5B66",
  "#937961",
  "#B3EEE1",
  "#C9DEF4",
  "#EA75A5",
  "#F2BC5C",
];

export const CHART_COLORS_DARK = [
  "#6d44b2",
  "#FFA497",
  "#478BDB",
  "#2ECDAA",
  "#FB5B66",
  "#937961",
  "#B3EEE1",
  "#C9DEF4",
  "#EA75A5",
  "#F2BC5C",
];

export function colorScaleForCategories(categories: string[], isDark = false) {
  const palette = isDark ? CHART_COLORS_DARK : CHART_COLORS;
  return {
    domain: categories,
    range: categories.map((_, index) => palette[index % palette.length]),
  };
}
