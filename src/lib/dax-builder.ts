import type { DateRange } from "@/hooks/use-date-range";
import { daxFormatDate } from "@/hooks/use-date-range";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";
import type { ActiveFilter } from "@/lib/filter-utils";
import { buildFilterArgs } from "@/lib/filter-utils";

const TREND_HINTS = ["date", "month", "year", "period", "quarter", "week", "day", "datetime"];

function escapeTableName(table: string): string {
  return `'${table.replace(/'/g, "''")}'`;
}

function columnRef(column: ModelColumn): string {
  return `${escapeTableName(column.table)}[${column.name}]`;
}

function tableRef(column: ModelColumn): string {
  return escapeTableName(column.table);
}

function measureRef(measure: ModelMeasure | string): string {
  if (typeof measure !== "string" && measure.rawColumn && measure.aggregation) {
    const agg = measure.aggregation;
    const table = escapeTableName(measure.table);
    return `${agg}(${table}[${measure.rawColumn}])`;
  }
  const name = typeof measure === "string" ? measure : measure.name;
  return `[${name}]`;
}

function isDateLike(column: ModelColumn): boolean {
  const dt = column.dataType?.toLowerCase() ?? "";
  if (dt === "datetime" || dt === "date" || dt === "time") return true;
  return TREND_HINTS.some((hint) => column.name.toLowerCase().includes(hint));
}

/** Builds the date group expression for client-side column naming, not for SUMMARIZECOLUMNS. */
function dateGroupExpr(column: ModelColumn): string {
  const ref = columnRef(column);
  const dt = column.dataType?.toLowerCase() ?? "";
  if (dt === "datetime" || dt === "date") {
    return `FORMAT(${ref}, "YYYY-MM")`;
  }
  return `LEFT(${ref}, 10)`;
}

function dateFilterClause(dateColumn: ModelColumn | undefined, range: DateRange | null): string {
  if (!dateColumn || !range?.from) return "";
  const col = columnRef(dateColumn);
  const from = daxFormatDate(range.from);
  const to = range.to ? daxFormatDate(range.to) : daxFormatDate(new Date());
  return `FILTER(ALL(${escapeTableName(dateColumn.table)}), ${col} >= DATEVALUE("${from}") && ${col} <= DATEVALUE("${to}"))`;
}

function extraFilterClauses(filters?: ActiveFilter[]): string {
  if (!filters) return "";
  const args = buildFilterArgs(filters);
  if (args.length === 0) return "";
  return ",\n    " + args.join(",\n    ");
}

export function buildKpiQuery(measure: ModelMeasure, filters?: ActiveFilter[]): string {
  const raw = measureRef(measure);
  const filterArgs = buildFilterArgs(filters ?? []);
  if (filterArgs.length > 0) {
    const inner = [raw, ...filterArgs].join(", ");
    return `EVALUATE ROW("Value", CALCULATE(${inner}))`;
  }
  return `EVALUATE ROW("Value", ${raw})`;
}

function xAggForMeasure(measure: ModelMeasure): string {
  if (measure.rawColumn && measure.aggregation) {
    const col = columnRef({ table: measure.table, name: measure.rawColumn } as ModelColumn);
    const aggLower = measure.aggregation.toLowerCase();
    if (aggLower === "count") return `COUNTX(CURRENTGROUP(), ${col})`;
    if (aggLower === "distinctcount") return `COUNTROWS(CURRENTGROUP())`;
    if (aggLower === "sum") return `SUMX(CURRENTGROUP(), ${col})`;
    if (aggLower === "avg") return `AVERAGEX(CURRENTGROUP(), ${col})`;
    if (aggLower === "min") return `MINX(CURRENTGROUP(), ${col})`;
    if (aggLower === "max") return `MAXX(CURRENTGROUP(), ${col})`;
  }
  return measureRef(measure);
}

export function buildSparklineQuery(
  dimension: ModelColumn,
  measure: ModelMeasure,
  topN = 12,
  dateRange?: DateRange | null,
  filters?: ActiveFilter[],
): string {
  if (isDateLike(dimension) && measure.rawColumn) {
    const dateExpr = dateGroupExpr(dimension);
    const table = tableRef(dimension);
    const agg = xAggForMeasure(measure);
    const tableName = escapeTableName(dimension.table);
    const filter = dateFilterClause(dimension, dateRange ?? null);
    const dateFilterPart = filter ? `,\n    KEEPFILTERS(${filter})` : "";
    const extra = extraFilterClauses(filters);

    return `EVALUATE
TOPN(
    ${topN},
    GROUPBY(
        ADDCOLUMNS(
            ${tableName}${dateFilterPart}${extra},
            "Period", ${dateExpr}
        ),
        [Period],
        "Value", ${agg}
    ),
    [Value], DESC
)
ORDER BY [Period] ASC`;
  }

  const dim = columnRef(dimension);
  const value = measureRef(measure);
  const filter = dateFilterClause(dimension, dateRange ?? null);
  const filterClause = filter ? `,\n    KEEPFILTERS(${filter})` : "";
  const extra = extraFilterClauses(filters);

  return `EVALUATE
TOPN(
    ${topN},
    SUMMARIZECOLUMNS(
        ${dim}${filterClause}${extra},
        "Value", ${value}
    ),
    [Value], DESC
)
ORDER BY ${dim} ASC`;
}

export function buildTrendQuery(
  dimension: ModelColumn,
  measure: ModelMeasure,
  topN = 24,
  dateRange?: DateRange | null,
  filters?: ActiveFilter[],
): string {
  if (isDateLike(dimension) && measure.rawColumn) {
    const dateExpr = dateGroupExpr(dimension);
    const tableName = escapeTableName(dimension.table);
    const agg = xAggForMeasure(measure);
    const filter = dateFilterClause(dimension, dateRange ?? null);
    const dateFilterPart = filter ? `,\n    KEEPFILTERS(${filter})` : "";
    const extra = extraFilterClauses(filters);

    return `EVALUATE
TOPN(
    ${topN},
    GROUPBY(
        ADDCOLUMNS(
            ${tableName}${dateFilterPart}${extra},
            "Period", ${dateExpr}
        ),
        [Period],
        "Value", ${agg}
    ),
    [Value], DESC
)
ORDER BY [Period] ASC`;
  }

  const dim = columnRef(dimension);
  const value = measureRef(measure);
  const filter = dateFilterClause(dimension, dateRange ?? null);
  const filterClause = filter ? `,\n    KEEPFILTERS(${filter})` : "";
  const extra = extraFilterClauses(filters);

  return `EVALUATE
TOPN(
    ${topN},
    SUMMARIZECOLUMNS(
        ${dim}${filterClause}${extra},
        "Value", ${value}
    ),
    [Value], DESC
)
ORDER BY ${dim} ASC`;
}

export function buildBreakdownQuery(
  dimension: ModelColumn,
  measure: ModelMeasure,
  topN = 10,
  dateRange?: DateRange | null,
  filters?: ActiveFilter[],
): string {
  const dim = columnRef(dimension);
  const value = measureRef(measure);

  const filter = dateRange?.from ? (
    dateRange.preset === "ALL" ? "" : `,\n    KEEPFILTERS(${dateFilterClause(dimension, dateRange)})`
  ) : "";

  const extra = extraFilterClauses(filters);

  return `EVALUATE
TOPN(
    ${topN},
    SUMMARIZECOLUMNS(
        ${dim}${filter}${extra},
        "Value", ${value}
    ),
    [Value], DESC
)
ORDER BY [Value] DESC`;
}

export function buildDetailQuery(
  dimension: ModelColumn,
  measures: ModelMeasure[],
  topN = 50,
  dateRange?: DateRange | null,
  filters?: ActiveFilter[],
): string {
  const dim = columnRef(dimension);
  const measureLines = measures
    .map((m, i) => `"M${i + 1}", ${measureRef(m)}`)
    .join(",\n        ");

  const orderMeasure = measures[0] ? measureRef(measures[0]) : "[Value]";

  const filter = dateRange?.from ? (
    dateRange.preset === "ALL" ? "" : `,\n    KEEPFILTERS(${dateFilterClause(dimension, dateRange)})`
  ) : "";

  const extra = extraFilterClauses(filters);

  return `EVALUATE
TOPN(
    ${topN},
    SUMMARIZECOLUMNS(
        ${dim}${filter}${extra},
        ${measureLines}
    ),
    ${orderMeasure}, DESC
)
ORDER BY ${orderMeasure} DESC`;
}

export function buildScatterQuery(
  xMeasure: ModelMeasure,
  yMeasure: ModelMeasure,
  dimension: ModelColumn,
  topN = 50,
  dateRange?: DateRange | null,
  filters?: ActiveFilter[],
): string {
  const dim = columnRef(dimension);
  const x = measureRef(xMeasure);
  const y = measureRef(yMeasure);

  const filter = dateRange?.from ? (
    dateRange.preset === "ALL" ? "" : `,\n    KEEPFILTERS(${dateFilterClause(dimension, dateRange)})`
  ) : "";

  const extra = extraFilterClauses(filters);

  return `EVALUATE
TOPN(
    ${topN},
    SUMMARIZECOLUMNS(
        ${dim}${filter}${extra},
        "X", ${x},
        "Y", ${y}
    ),
    [X], DESC
)
ORDER BY [X] DESC`;
}
