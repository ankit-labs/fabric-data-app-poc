import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";
import { CATEGORY_HINTS, TREND_HINTS } from "@/lib/schema-utils";

export type QueryType = "kpi" | "trend" | "breakdown" | "detail" | "scatter" | "custom";

export interface ParsedIntent {
  type: QueryType;
  measures: ModelMeasure[];
  dimension?: ModelColumn;
  dimension2?: ModelColumn;
  topN: number;
  chartType?: string;
  label: string;
  confidence: number;
}

interface ConversationContext {
  lastIntent: ParsedIntent | null;
  lastQuery: string;
}

const CHART_KEYWORDS: Record<string, string> = {
  bar: "Bar Chart",
  column: "Bar Chart",
  line: "Line Chart",
  area: "Area Chart",
  scatter: "Scatter Plot",
  bubble: "Bubble Chart",
  pie: "Pie Chart",
  donut: "Donut Chart",
  heatmap: "Heatmap",
  treemap: "Treemap",
};

const TYPE_ALIASES: Record<string, QueryType> = {
  "trend": "trend",
  "trendline": "trend",
  "over time": "trend",
  "by month": "trend",
  "by year": "trend",
  "by date": "trend",
  "timeline": "trend",
  "breakdown": "breakdown",
  "by category": "breakdown",
  "distribution": "breakdown",
  "top": "breakdown",
  "detail": "detail",
  "list": "detail",
  "table": "detail",
  "grid": "detail",
  "all": "detail",
  "scatter": "scatter",
  "correlation": "scatter",
  "vs": "scatter",
  "versus": "scatter",
  "kpi": "kpi",
  "value": "kpi",
  "metric": "kpi",
  "number": "kpi",
  "count": "kpi",
  "total": "kpi",
};

const BUSINES_NAMES: Record<string, string> = {
  "condition_source_value": "Condition",
  "condition_source_concept_id": "Condition ID",
  "condition_start_datetime": "Condition Start Date",
  "condition_start_year": "Condition Year",
  "procedure_source_value": "Procedure",
  "procedure_source_concept_id": "Procedure ID",
  "procedure_date": "Procedure Date",
  "visit_source_value": "Visit Type",
  "visit_start_datetime": "Visit Start Date",
  "visit_end_datetime": "Visit End Date",
  "year_of_birth": "Birth Year",
  "person_id": "Person ID",
  "gender_source_value": "Gender",
  "race_source_value": "Race",
  "ethnicity_source_value": "Ethnicity",
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function findMeasures(text: string, measures: ModelMeasure[]): ModelMeasure[] {
  const lower = text.toLowerCase();
  const matched: ModelMeasure[] = [];

  for (const m of measures) {
    const name = m.name.toLowerCase();
    if (lower.includes(name)) {
      matched.push(m);
    }
  }

  return matched.slice(0, 3);
}

function findColumn(text: string, columns: ModelColumn[]): ModelColumn | undefined {
  const lower = text.toLowerCase();
  let best: ModelColumn | undefined;
  let bestScore = 0;

  for (const c of columns) {
    const name = c.name.toLowerCase();
    const display = (BUSINES_NAMES[c.name] ?? c.name).toLowerCase();

    const inRawName = lower.includes(name);
    const inDisplayName = lower.includes(display);

    if (!inRawName && !inDisplayName) continue;

    let score = name.length;
    if (inDisplayName) score += 5;
    if (c.dataType === "DateTime" || c.dataType === "Date") score += 5;
    if (TREND_HINTS.some((h) => name.includes(h))) score += 3;
    if (CATEGORY_HINTS.some((h) => name.includes(h))) score += 2;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

function extractTopN(text: string): number {
  const match = text.match(/top\s+(\d+)/i);
  return match ? parseInt(match[1], 10) : 10;
}

function detectChartType(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const [keyword, chartType] of Object.entries(CHART_KEYWORDS)) {
    if (lower.includes(keyword)) return chartType;
  }
  return undefined;
}

function detectQueryType(text: string): QueryType | null {
  const lower = text.toLowerCase();
  for (const [keyword, qtype] of Object.entries(TYPE_ALIASES)) {
    if (lower.includes(keyword)) return qtype;
  }
  return null;
}

export function parseIntent(
  input: string,
  measures: ModelMeasure[],
  columns: ModelColumn[],
  context?: ConversationContext | null,
): ParsedIntent | null {
  const text = normalize(input);
  if (!text) return null;

  const matchedMeasures = findMeasures(text, measures);
  const allMeasures = measures;
  const dimension = findColumn(text, columns);
  const topN = extractTopN(text);
  const chartType = detectChartType(text);
  const explicitType = detectQueryType(text);

  const hasCustom = /create|make|build|show me a/i.test(input);
  const primaryMeasure = matchedMeasures[0] ?? allMeasures[0];
  if (!primaryMeasure) return null;

  if (hasCustom && chartType && dimension && matchedMeasures.length >= 1) {
    return {
      type: "custom",
      measures: matchedMeasures,
      dimension,
      topN,
      chartType,
      label: `Creating ${chartType.toLowerCase()} — ${matchedMeasures.map((m) => m.name).join(", ")} by ${BUSINES_NAMES[dimension.name] ?? dimension.name}`,
      confidence: 0.7,
    };
  }

  if (explicitType === "trend" || (matchedMeasures.length === 1 && !explicitType && /\d{4}/.test(input))) {
    const trendDim = dimension ?? columns.find(
      (c) => c.dataType === "DateTime" || c.dataType === "Date" || TREND_HINTS.some((h) => c.name.toLowerCase().includes(h)),
    );
    return {
      type: "trend",
      measures: [primaryMeasure],
      dimension: trendDim,
      topN: /last\s+(\d+)/i.test(input) ? Math.min(parseInt(input.match(/last\s+(\d+)/i)![1], 10), 60) : topN,
      label: `Trend of ${primaryMeasure.name}`,
      confidence: dimension ? 0.85 : 0.5,
    };
  }

  if (explicitType === "breakdown" || (matchedMeasures.length >= 1 && dimension && /breakdown|by|per|each/i.test(input))) {
    return {
      type: "breakdown",
      measures: [primaryMeasure],
      dimension,
      topN,
      label: `Top ${topN} ${BUSINES_NAMES[dimension.name] ?? dimension.name} by ${primaryMeasure.name}`,
      confidence: 0.85,
    };
  }

  if (explicitType === "detail") {
    return {
      type: "detail",
      measures: matchedMeasures.length > 0 ? matchedMeasures : allMeasures.slice(0, 3),
      dimension: dimension ?? columns[0],
      topN: Math.max(topN, 50),
      label: `Detail: ${BUSINES_NAMES[dimension?.name ?? columns[0]?.name ?? ""] ?? dimension?.name ?? "Data"} with ${(matchedMeasures.length > 0 ? matchedMeasures : allMeasures.slice(0, 3)).map((m) => m.name).join(", ")}`,
      confidence: 0.75,
    };
  }

  if (explicitType === "scatter" || /scatter|correlation|vs\.?|versus/i.test(input)) {
    if (matchedMeasures.length >= 2) {
      return {
        type: "scatter",
        measures: matchedMeasures,
        dimension: columns.find((c) => c !== dimension) ?? columns[0],
        dimension2: dimension,
        topN,
        label: `Scatter: ${matchedMeasures[0].name} vs ${matchedMeasures[1].name}`,
        confidence: 0.75,
      };
    }
    if (context?.lastIntent && context.lastIntent.measures.length >= 2) {
      return {
        type: "scatter",
        measures: context.lastIntent.measures,
        dimension: context.lastIntent.dimension,
        dimension2: context.lastIntent.dimension2 ?? columns.find((c) => c.dataType === "String"),
        topN,
        label: `Scatter: ${context.lastIntent.measures[0].name} vs ${context.lastIntent.measures[1].name}`,
        confidence: 0.65,
      };
    }
  }

  if (primaryMeasure) {
    return {
      type: explicitType ?? (matchedMeasures.length > 0 ? "kpi" : "kpi"),
      measures: matchedMeasures.length > 0 ? matchedMeasures : (explicitType === "kpi" ? [primaryMeasure] : allMeasures.slice(0, 4)),
      topN: 1,
      label: matchedMeasures.length > 0
        ? matchedMeasures.map((m) => m.name).join(", ")
        : `Showing ${allMeasures.slice(0, 4).map((m) => m.name).join(", ")}`,
      confidence: matchedMeasures.length > 0 ? 0.9 : 0.35,
    };
  }

  return null;
}

export function generateSuggestedQuestions(
  measures: ModelMeasure[],
  columns: ModelColumn[],
): string[] {
  const qs: string[] = [];
  const primary = measures[0];
  const trendCol = columns.find(
    (c) => c.dataType === "DateTime" || c.dataType === "Date" || TREND_HINTS.some((h) => c.name.toLowerCase().includes(h)),
  );
  const catCol = columns.find(
    (c) => CATEGORY_HINTS.some((h) => c.name.toLowerCase().includes(h)),
  );

  if (primary) {
    qs.push(`Show me ${primary.name}`);
    if (trendCol) qs.push(`Trend of ${primary.name} by month`);
    if (catCol) qs.push(`Top 10 conditions by ${primary.name}`);
    qs.push(`List all conditions by ${primary.name}`);
  }

  if (measures.length >= 2 && measures[1]) {
    qs.push(`Show me ${measures[1].name}`);
    qs.push(`Compare ${measures[0].name} vs ${measures[1].name}`);
  }

  if (measures.length >= 3 && measures[2]) {
    qs.push(`Breakdown of ${measures[2].name} by condition`);
  }

  qs.push("What are the top conditions?");
  qs.push("Show me a trend of conditions this year");

  return qs.slice(0, 8);
}
