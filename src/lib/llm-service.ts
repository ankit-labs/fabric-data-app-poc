import type { ModelColumn, ModelMeasure, ParsedIntent, QueryType } from "@/lib/chat-intent";

interface LLMConfig {
  endpoint: string;
  apiKey: string;
  model: string;
  proxyUrl?: string;
}

let config: LLMConfig | null = null;

export function configureLLM(cfg: LLMConfig) {
  config = cfg;
}

export function getLLMConfig(): LLMConfig | null {
  if (config) return config;

  const endpoint = import.meta.env.VITE_RAYFIN_LLM_ENDPOINT as string | undefined;
  const apiKey = import.meta.env.VITE_RAYFIN_LLM_API_KEY as string | undefined;
  const model = import.meta.env.VITE_RAYFIN_LLM_MODEL as string | undefined;
  const proxyUrl = import.meta.env.VITE_RAYFIN_LLM_PROXY as string | undefined;

  if (endpoint && apiKey && model) {
    config = { endpoint, apiKey, model, proxyUrl };
    return config;
  }

  return null;
}

function buildSystemPrompt(
  measures: ModelMeasure[],
  columns: ModelColumn[],
): string {
  const measureList = measures
    .map((m) => `  - "${m.name}" (table: ${m.table})`)
    .join("\n");

  const columnList = columns
    .map((c) => `  - "${c.name}" (table: ${c.table}, type: ${c.dataType})`)
    .join("\n");

  return `You are a clinical data analyst assistant. You help users explore healthcare data from an OMOP CDM semantic model.

Available measures (KPIs):
${measureList || "  (none — use COUNT/DISTINCTCOUNT on ID columns)"}

Available dimensions (columns):
${columnList || "  (none)"}

When a user asks a question, respond with ONLY a valid JSON object (no markdown, no code fences, no explanation) containing:
{
  "intent": "kpi" | "trend" | "breakdown" | "detail" | "scatter" | "custom",
  "measures": ["exact measure names from the list above"],
  "dimension": "exact column name or null",
  "dimension2": "second column name or null",
  "topN": number,
  "chartType": "Bar Chart" | "Line Chart" | "Area Chart" | "Scatter Plot" | "Donut Chart" | null,
  "label": "short human-readable description of what will be shown",
  "response": "a friendly insightful response in 1-2 sentences explaining what you are showing the user"
}

Rules:
- **Intent mapping:**
  - kpi: asking for a single number/value/metric. No dimension needed.
  - trend: asking about change over time. Use a date/datetime column as dimension.
  - breakdown: asking about categories, top N, breakdown by X. Use a string column.
  - detail: asking for a list, table, or "all" data. Use topN=50 or more.
  - scatter: comparing two metrics against each other. Needs 2 measures.
  - custom: asking for a specific chart type or visualization.
- Map the user's question to the closest measure and column names from the available list. If the user asks about "patients", use "Total Patients". If they ask about "conditions" or "diagnoses", use "Total Conditions".
- Use business-friendly names in the "label" and "response" fields.
- The "response" should be conversational and include relevant insights about the data.
- Output ONLY valid JSON. No other text.`;
}

function extractJSON(text: string): Record<string, unknown> | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function buildRequestUrl(cfg: LLMConfig): string {
  const chatUrl = `${cfg.endpoint.replace(/\/+$/, "")}/chat/completions`;

  // Dev mode: use the Vite dev server proxy (bypasses CORS)
  if (import.meta.env.DEV) {
    return "/api/proxy/llm";
  }

  // Production with explicit proxy URL
  if (cfg.proxyUrl) {
    const proxy = cfg.proxyUrl.replace(/\/+$/, "");
    return `${proxy}?url=${encodeURIComponent(chatUrl)}`;
  }

  // Fallback: try direct (will fail if API doesn't support CORS)
  console.warn("[LLM] No CORS proxy configured. Direct fetch from browser may be blocked by CORS.");
  return chatUrl;
}

async function tryFetch(
  url: string,
  body: Record<string, unknown>,
  apiKey: string,
): Promise<Response | null> {
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    // Vite proxy in dev mode strips auth — API key is injected server-side
    if (!import.meta.env.DEV) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (res.ok) return res;

    const text = await res.text().catch(() => "");
    console.warn(`[LLM] HTTP ${res.status} from ${url}:`, text.slice(0, 300));
    return null;
  } catch (err) {
    console.warn(`[LLM] fetch failed for ${url}:`, err);
    return null;
  }
}

export async function parseWithLLM(
  question: string,
  measures: ModelMeasure[],
  columns: ModelColumn[],
): Promise<{ intent: ParsedIntent | null; response: string } | null> {
  const cfg = getLLMConfig();
  if (!cfg) {
    console.warn("[LLM] not configured — no env vars found");
    return null;
  }

  const systemPrompt = buildSystemPrompt(measures, columns);
  const requestBody = {
    model: cfg.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: question },
    ],
    temperature: 0.3,
    max_tokens: 2048,
    top_p: 0.95,
  };

  const url = buildRequestUrl(cfg);
  console.log(`[LLM] posting to ${url}`);
  const res = await tryFetch(url, requestBody, cfg.apiKey);

  if (!res) {
    console.warn("[LLM] all fetch attempts failed");
    return null;
  }

  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = body?.choices?.[0]?.message?.content;
  if (!content) {
    console.warn("[LLM] no content in response", body);
    return null;
  }

  console.log("[LLM] raw response:", content.slice(0, 250));

  const json = extractJSON(content);
  if (!json) {
    console.warn("[LLM] no JSON found in response");
    return { intent: null, response: content };
  }

  const intentType = String(json.intent ?? "") as QueryType;
  const measureNames = (json.measures as string[]) ?? [];

  const matchedMeasures = measureNames
    .map((name) => measures.find((m) => m.name === name))
    .filter(Boolean) as ModelMeasure[];

  const dimensionName = String(json.dimension ?? "");
  const dimension2Name = String(json.dimension2 ?? "");

  const matchedDimension = dimensionName
    ? columns.find(
        (c) =>
          c.name === dimensionName ||
          c.name.toLowerCase() === dimensionName.toLowerCase(),
      )
    : undefined;

  const matchedDimension2 = dimension2Name
    ? columns.find(
        (c) =>
          c.name === dimension2Name ||
          c.name.toLowerCase() === dimension2Name.toLowerCase(),
      )
    : undefined;

  const intent: ParsedIntent = {
    type: intentType || "kpi",
    measures: matchedMeasures.length > 0 ? matchedMeasures : measures.slice(0, 1),
    dimension: matchedDimension,
    dimension2: matchedDimension2,
    topN: (json.topN as number) ?? 10,
    chartType: (json.chartType as string) ?? undefined,
    label: String(json.label ?? ""),
    confidence: 0.85,
  };

  return {
    intent,
    response: String(json.response ?? ""),
  };
}
