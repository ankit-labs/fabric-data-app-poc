import type { QueryTable } from "@microsoft/fabric-app-data";

export interface ModelMeasure {
    table: string;
    name: string;
    format?: string;
    state?: string;
    rawColumn?: string;
    aggregation?: "COUNT" | "DISTINCTCOUNT" | "SUM";
}

export interface ModelColumn {
    table: string;
    name: string;
    dataType: string;
    dataCategory?: string;
    format?: string;
    isUnique?: boolean;
}

export interface DashboardSelections {
    kpiMeasures: ModelMeasure[];
    primaryMeasure: ModelMeasure | undefined;
    categoryColumn: ModelColumn | undefined;
    trendColumn: ModelColumn | undefined;
    detailMeasures: ModelMeasure[];
}

function rowValue(row: unknown[], index: number): string {
    const value = row[index];
    return value == null ? "" : String(value);
}

function columnIndex(table: QueryTable, ...candidates: string[]): number {
    for (const candidate of candidates) {
        const idx = table.columns.findIndex(
            (col) => col.name === candidate || col.name === `[${candidate}]`,
        );
        if (idx >= 0) return idx;
    }
    return -1;
}

export function parseMeasures(table: QueryTable): ModelMeasure[] {
    const tableIdx = columnIndex(table, "Table");
    const measureIdx = columnIndex(table, "Measure");
    const formatIdx = columnIndex(table, "Format");
    const stateIdx = columnIndex(table, "State");

    if (measureIdx < 0) return [];

    return table.rows
        .map((row) => ({
            table: tableIdx >= 0 ? rowValue(row, tableIdx) : "",
            name: rowValue(row, measureIdx),
            format: formatIdx >= 0 ? rowValue(row, formatIdx) || undefined : undefined,
            state: stateIdx >= 0 ? rowValue(row, stateIdx) || undefined : undefined,
        }))
        .filter((m) => m.name.length > 0 && m.state !== "SemanticError");
}

export function parseColumns(table: QueryTable): ModelColumn[] {
    const tableIdx = columnIndex(table, "Table");
    const columnIdx = columnIndex(table, "Column");
    const dataTypeIdx = columnIndex(table, "DataType");
    const dataCategoryIdx = columnIndex(table, "DataCategory");
    const formatIdx = columnIndex(table, "Format");
    const isUniqueIdx = columnIndex(table, "IsUnique");

    if (columnIdx < 0) return [];

    return table.rows
        .map((row) => ({
            table: tableIdx >= 0 ? rowValue(row, tableIdx) : "",
            name: rowValue(row, columnIdx),
            dataType: dataTypeIdx >= 0 ? rowValue(row, dataTypeIdx) : "String",
            dataCategory:
                dataCategoryIdx >= 0
                    ? rowValue(row, dataCategoryIdx) || undefined
                    : undefined,
            format: formatIdx >= 0 ? rowValue(row, formatIdx) || undefined : undefined,
            isUnique: isUniqueIdx >= 0 ? rowValue(row, isUniqueIdx) === "true" : undefined,
        }))
        .filter((c) => c.name.length > 0);
}

export const CATEGORY_HINTS = [
    "category",
    "region",
    "country",
    "segment",
    "department",
    "product",
    "name",
    "type",
    "status",
    "channel",
    "brand",
    "class",
    "group",
    "source",
    "gender",
];

export const TREND_HINTS = ["date", "month", "year", "period", "quarter", "week", "day", "datetime"];

function scoreColumn(name: string, hints: string[]): number {
    const lower = name.toLowerCase();
    let score = 0;
    for (const hint of hints) {
        if (lower.includes(hint)) score += 10;
    }
    if (lower.endsWith("name")) score += 4;
    if (lower.endsWith("id") || lower.endsWith("key")) score -= 6;
    if (lower.endsWith("source_value")) score += 5;
    if (lower.endsWith("_datetime")) score += 5;
    return score;
}

export function pickCategoryColumn(columns: ModelColumn[]): ModelColumn | undefined {
    const candidates = columns.filter(
        (c) =>
            c.dataType === "String" ||
            c.dataType === "Text" ||
            c.dataCategory === "Regular",
    );

    return [...candidates].sort(
        (a, b) => scoreColumn(b.name, CATEGORY_HINTS) - scoreColumn(a.name, CATEGORY_HINTS),
    )[0];
}

export function pickTrendColumn(columns: ModelColumn[]): ModelColumn | undefined {
    const dateColumns = columns.filter(
        (c) =>
            c.dataType === "DateTime" ||
            c.dataCategory === "Time" ||
            TREND_HINTS.some((hint) => c.name.toLowerCase().includes(hint)),
    );

    return [...dateColumns].sort(
        (a, b) => scoreColumn(b.name, TREND_HINTS) - scoreColumn(a.name, TREND_HINTS),
    )[0];
}

export function synthesizeMeasures(columns: ModelColumn[]): ModelMeasure[] {
    const idColumns = columns.filter(
        (c) =>
            !c.name.startsWith("RowNumber") &&
            c.dataType === "Integer" &&
            c.name.endsWith("_id") &&
            !c.isUnique
    );

    const tables = [...new Set(idColumns.map((c) => c.table))];

    const result: ModelMeasure[] = [];

    const personId = columns.find(
        (c) => c.name === "person_id" && c.table === "OMOP_Person"
    );
    if (personId) {
        result.push({
            table: "OMOP_Person",
            name: "Total Patients",
            rawColumn: "person_id",
            aggregation: "DISTINCTCOUNT",
            format: "#,0",
        });
    }

    const conditionId = columns.find(
        (c) => c.name === "condition_occurrence_id" && c.table === "OMOP_ConditionOccurrence"
    );
    if (conditionId) {
        result.push({
            table: "OMOP_ConditionOccurrence",
            name: "Total Conditions",
            rawColumn: "condition_occurrence_id",
            aggregation: "COUNT",
            format: "#,0",
        });
        result.push({
            table: "OMOP_ConditionOccurrence",
            name: "Unique Conditions",
            rawColumn: "condition_source_value",
            aggregation: "DISTINCTCOUNT",
            format: "#,0",
        });
    }

    const procedureId = columns.find(
        (c) => c.name === "procedure_occurrence_id" && c.table === "OMOP_ProcedureOccurrence"
    );
    if (procedureId) {
        result.push({
            table: "OMOP_ProcedureOccurrence",
            name: "Total Procedures",
            rawColumn: "procedure_occurrence_id",
            aggregation: "COUNT",
            format: "#,0",
        });
        result.push({
            table: "OMOP_ProcedureOccurrence",
            name: "Unique Procedures",
            rawColumn: "procedure_source_value",
            aggregation: "DISTINCTCOUNT",
            format: "#,0",
        });
    }

    const visitId = columns.find(
        (c) => c.name === "visit_occurrence_id" && c.table === "OMOP_VisitOccurrence"
    );
    if (visitId) {
        result.push({
            table: "OMOP_VisitOccurrence",
            name: "Total Visits",
            rawColumn: "visit_occurrence_id",
            aggregation: "COUNT",
            format: "#,0",
        });
    }

    const measurementId = columns.find(
        (c) => c.name === "measurement_id" && c.table === "OMOP_Measurement"
    );
    if (measurementId) {
        result.push({
            table: "OMOP_Measurement",
            name: "Total Measurements",
            rawColumn: "measurement_id",
            aggregation: "COUNT",
            format: "#,0",
        });
    }

    return result;
}

export function buildDashboardSelections(
    measures: ModelMeasure[],
    columns: ModelColumn[],
): DashboardSelections {
    const effectiveMeasures =
        measures.length > 0 ? measures : synthesizeMeasures(columns);

    const priorityOrder = ["Total Conditions", "Total Procedures", "Total Patients", "Total Visits"];
    const sorted = [...effectiveMeasures].sort(
        (a, b) => {
            const ia = priorityOrder.indexOf(a.name);
            const ib = priorityOrder.indexOf(b.name);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        }
    );

    const kpiMeasures = sorted.slice(0, 4);
    const primaryMeasure = kpiMeasures[0];

    const conditionSource = columns.find(
        (c) => c.name === "condition_source_value" && c.table === "OMOP_ConditionOccurrence"
    );
    const procedureDatetime = columns.find(
        (c) => c.name === "condition_start_datetime" && c.table === "OMOP_ConditionOccurrence"
    );
    const visitDatetime = columns.find(
        (c) => c.name === "visit_start_datetime" && c.table === "OMOP_VisitOccurrence"
    );

    const categoryColumn = conditionSource ?? pickCategoryColumn(columns);
    const trendColumn = procedureDatetime ?? visitDatetime ?? pickTrendColumn(columns) ?? categoryColumn;
    const detailMeasures = sorted.slice(0, Math.min(3, sorted.length));

    return {
        kpiMeasures,
        primaryMeasure,
        categoryColumn,
        trendColumn,
        detailMeasures,
    };
}

export function defaultFormatForMeasure(measure: ModelMeasure): string {
    if (measure.format) return measure.format;
    const lower = measure.name.toLowerCase();
    if (lower.includes("percent") || lower.includes("rate") || lower.includes("margin")) {
        return "0.0%";
    }
    if (
        lower.includes("revenue") ||
        lower.includes("sales") ||
        lower.includes("amount") ||
        lower.includes("cost") ||
        lower.includes("profit")
    ) {
        return "$#,0";
    }
    return "#,0";
}
