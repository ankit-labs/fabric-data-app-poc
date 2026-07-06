# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite dev server (predev auto-runs: rayfin env --framework vite)
npm run build        # Generates fabric.generated.ts, tsc --noCheck, then Vite build
npm run build:fabric # Same as build — alias used by rayfin.yml deployment
npm run preview      # Preview production build locally
npm run lint         # ESLint
npm run test         # Vitest (jsdom, co-located *.spec.ts/tsx files)
npm run test:watch   # Vitest watch mode
npm run test:fabric  # Playwright — opens Fabric portal for visual validation (not unit tests)
```

Environment variables are **generated automatically** by `rayfin env --framework vite` (hooked as `predev`/`prebuild`) and written to `.env.local`. Do not hand-edit `.env.local`.

**Dev access inside Fabric:** The app only renders inside the Fabric portal iframe. In local dev, append `&devUri=http://localhost:5173` to the Fabric portal URL to sideload the local Vite server.

**Testing DAX queries against the real model:**
```bash
npx fabric-app-data query omopModel "EVALUATE ROW(\"Count\", COUNTROWS(OMOP_Person))"
```

## Architecture

This is a React 19 + Vite + TypeScript **SPA that runs exclusively inside a Microsoft Fabric portal iframe**. There is no backend — all data flows through the Fabric host via `postMessage`.

### Startup sequence (`src/main.tsx`)

1. `bootstrapAuth()` — creates Rayfin auth service (must run before React mounts)
2. `AuthProvider` — calls `initEmbeddedAuth()` once; communicates with the Fabric host via postMessage
3. `AuthGate` — blocks render entirely if not running inside a Fabric iframe (app cannot run standalone)
4. `<App />` → `<DashboardPage />`

### Data flow (no backend)

```
Fabric host iframe
  ↓ postMessage auth handshake
AuthProvider (use-auth.tsx)
  ↓ getFabricClient() singleton
EmbedFabricApiProxy → SemanticModelMessageClient
  ↓ DAX query string
useSemanticModelQuery hook
  → result.status === "error" (SDK never throws — always check status)
```

**`src/lib/fabric-client.ts`** — `getFabricClient()` returns a singleton `FabricClient`. All DAX queries go through it.

**`fabric.yaml`** — defines two connection aliases (`pocModel`, `omopModel`). The active connection used by all discovery queries is `omopModel`.

**`src/fabric.generated.ts`** — auto-generated from `fabric.yaml`. **Do not edit.**

### Schema discovery

On mount, `src/hooks/use-model-schema.ts` runs `INFO.VIEW.MEASURES()` and `INFO.VIEW.COLUMNS()` DAX queries (from `src/queries/discovery/`) against the `omopModel` connection. `schema-utils.ts` parses results and uses heuristic keyword scoring to produce `DashboardSelections` — which KPI measures, primary measure, category column, and trend column to render. Charts and KPIs are driven by this discovery, not hardcoded fields.

### DAX construction (`src/lib/dax-builder.ts`)

Exports builders for each visual type: `buildKpiQuery`, `buildTrendQuery`, `buildBreakdownQuery`, `buildDetailQuery`, `buildScatterQuery`, `buildSparklineQuery`. These handle date filtering via `DATEVALUE`, `KEEPFILTERS`, and `buildFilterArgs` for active filter state.

### Chat / NL Q&A

`src/components/chat/ChatPanel.tsx` parses user questions via two strategies tried in order:
1. **LLM mode** — POST to `VITE_RAYFIN_LLM_ENDPOINT` (proxied in dev via Vite's `/api/proxy/llm` to avoid CORS; see `vite.config.ts`). Returns a JSON intent object.
2. **Keyword fallback** — `src/lib/chat-intent.ts` uses regex + fuzzy matching against schema names and `TYPE_ALIASES`/`CHART_KEYWORDS` constants.

### Writeback / transanalytical

`src/components/transanalytical/TransanalyticalPage.tsx` provides condition annotations, data quality flags, and what-if adjustments. All state is **in-memory** via `src/lib/writeback-store.ts` (`useSyncExternalStore`). No persistence is wired up; production use requires a Rayfin data service or Fabric Lakehouse API.

### Vite dev-server plugins (`vite.config.ts`)

- **`localNetworkAccessPlugin`** — adds `Access-Control-Allow-Private-Network: true` and handles preflight OPTIONS. Required because the Fabric portal (HTTPS) embeds localhost (HTTP).
- **`llmProxyPlugin`** — forwards `/api/proxy/llm` to `VITE_RAYFIN_LLM_ENDPOINT`, injecting the API key server-side so it never reaches the browser.

## Key directories

| Path | Contents |
|------|----------|
| `src/components/dashboard/` | All dashboard UI (KPI cards, trend/breakdown/detail charts, filter panel) |
| `src/components/chat/` | Chat panel, message rendering, visual result component |
| `src/components/transanalytical/` | Writeback workflows (annotations, flags, what-if) |
| `src/hooks/` | Data-fetching hooks (`use-semantic-model-query`, `use-model-schema`, `use-filters`, etc.) |
| `src/lib/` | Pure logic: DAX builders, schema utils, query result mapping, writeback store, LLM service |
| `src/queries/` | `.dax` files and Vega-Lite JSON specs |
| `.agents/skills/` | 11 agent skill directories (dax-authoring, fabric-sdk, query-design, visuals, etc.) |
| `scripts/` | 80+ one-off `.mjs` POC automation scripts — not part of the app runtime |
| `rayfin/` | Rayfin deployment config (`rayfin.yml`) |

## Environment variables

Generated by `rayfin env --framework vite`. All are `VITE_` prefixed (browser-exposed):

| Variable | Purpose |
|----------|---------|
| `VITE_RAYFIN_API_URL` | Rayfin API base URL |
| `VITE_RAYFIN_PUBLISHABLE_KEY` | Rayfin publishable key (`pk-...`) |
| `VITE_FABRIC_WORKSPACE_ID` | Fabric workspace ID |
| `VITE_FABRIC_ITEM_ID` | Fabric item ID |
| `VITE_FABRIC_PORTAL_URL` | Fabric portal base URL |
| `VITE_RAYFIN_LLM_ENDPOINT` | (optional) LLM API endpoint for chat |
| `VITE_RAYFIN_LLM_API_KEY` | (optional) LLM API key |
| `VITE_RAYFIN_LLM_MODEL` | (optional) LLM model name |

## Critical rules (from AGENTS.md)

1. **No mock/fake/hardcoded data** — all data must come from real Power BI semantic models via DAX.
2. **Never guess column or measure names** — run `npx fabric-app-data query` against the model first; check `INFO.VIEW.COLUMNS()` / `INFO.VIEW.MEASURES()`.
3. **SDK never throws** — always check `result.status === "error"` after `useSemanticModelQuery`.
4. **`src/fabric.generated.ts` is auto-generated** — never edit it manually; it is regenerated by `npm run build`.
5. **No localStorage** — fetch data on demand; session state only.

### DAX pitfalls

- `SUMMARIZECOLUMNS` does not accept expressions as group-by columns. For date grouping use `ADDCOLUMNS(GROUPBY(...), "Period", FORMAT(...))`.
- OMOP stores datetime as Text — `DATEVALUE()` may fail on these; prefer `LEFT(col, 10)`.
- For date-like dimensions `buildTrendQuery` uses `GROUPBY`+`ADDCOLUMNS`; for other dimensions it uses `SUMMARIZECOLUMNS` — match the pattern when writing custom queries.

## Agent skills

Detailed guidance for common tasks lives in `.agents/skills/`:
- **`dax-authoring`** — DAX query patterns, time intelligence, anti-patterns
- **`query-design`** — filter strategy, query composition patterns
- **`fabric-sdk`** — TypeScript SDK type reference
- **`visuals`** — VegaVisual, DataGrid formatting
- **`schema-discovery`** — INFO.VIEW.* query usage
- **`app-validation`** — Playwright-based testing against the Fabric portal
- **`rayfin`** — Rayfin platform usage and deployment
