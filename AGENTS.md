# Agent Instructions

## What this is

A React app (Vite + Tailwind v4) that connects to **Power BI semantic models published to the Fabric cloud service** (not local `.pbix`). It discovers schema via `INFO.VIEW.*` DAX queries, auto-generates a dashboard with KPIs/trend/breakdown/grid charts, and renders them with `VegaVisual` and `DataGrid`. Auth is via **Rayfin + Fabric portal embedding** — the app **only works inside the Fabric portal iframe** (no standalone dev mode).

## Project structure

```
src/
├── main.tsx                        # App entry: Rayfin auth + AuthGate + ThemeProvider + ErrorBoundary
├── App.tsx                         # Root component routing
├── global.css                      # Tailwind v4 @theme design tokens (light + dark)
├── fabric.generated.ts             # AUTO-GENERATED — do not edit
├── components/
│   ├── auth-gate.component.tsx     # Shows "Connecting to Fabric…" or "Can't open outside Fabric"
│   └── dashboard/                  # DashboardPage, KpiCards, TrendChart, BreakdownChart, DetailGrid, ChartCard, etc.
├── hooks/
│   ├── use-auth.tsx / auth.context.ts         # Rayfin auth provider + context
│   ├── use-theme.ts / theme.context.ts        # dark/light toggle
│   ├── use-semantic-model-query.ts            # DAX query hook (proxy via postMessage)
│   └── use-model-schema.ts                    # Discovers measures + columns, auto-selects KPIs/charts
├── lib/
│   ├── dax-builder.ts              # Dynamic DAX builders: buildKpiQuery, buildTrendQuery, buildBreakdownQuery, buildDetailQuery
│   ├── query-result-utils.ts       # mapTrendTable, mapBreakdownTable, mapDetailTable — QueryTable → DataTable
│   ├── to-data-table.ts            # toDataTable(table, columnMetadata) — apply displayName + format from metadata
│   ├── schema-utils.ts             # Schema parsing + dashboard selection heuristics
│   ├── fabric-client.ts            # FabricClient singleton (EmbedFabricApiProxy)
│   └── utils.ts                    # cn() = clsx + tailwind-merge
├── queries/
│   ├── discovery/                  # INFO.VIEW.COLUMNS() + INFO.VIEW.MEASURES() — flat exports, not factory functions
│   ├── poc/                        # INFO.TABLES() — flat export
│   └── dashboard/                  # Vega-Lite .json specs only (no .dax — queries are built dynamically in dax-builder.ts)
├── services/                       # rayfin-auth.service.ts
└── test/setup.ts                   # Vitest setup (jsdom + @testing-library/jest-dom)
rayfin/rayfin.yml                   # Deployment config (auth, static hosting, buildCommand)
scripts/open-fabric-portal.mjs      # Launches Playwright with Edge + LNA flags to open embed URL
.agents/skills/                     # 10 skill files for deep dives (app-design, visuals, dax-authoring, etc.)
.mcp.json                           # rayfin MCP server
.playwright-config.json             # Edge + LNA-disabling flags for Fabric portal embed
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | `rayfin env --framework vite` (predev) then `vite` |
| `npm run build` | `npx fabric-app-data generate -o src/fabric.generated.ts` + `tsc -b --noCheck` + `vite build` |
| `npm run build:fabric` | Same as `build` — used by `rayfin/rayfin.yml` deploy |
| `npm run lint` | `eslint .` (no config for `lint` under scripts) |
| `npm run test` | `vitest run` |
| `npm run test:watch` | `vitest` (watch mode) |
| `npm run test:fabric` | **Not unit tests** — opens Fabric portal via playwright-cli for visual validation |
| `npx fabric-app-data query <alias> --query '<DAX>'` | Test DAX queries against real model (identical pipeline to runtime) |

## Critical context (would be easy to miss)

- **`predev`/`prebuild`** run `rayfin env --framework vite` to generate `.env.local` from `rayfin/.env`. If you add new env vars, put them in `rayfin/.env`.
- **Build** runs `tsc -b --noCheck` (type-checks without emitting) then `vite build`. The `--noCheck` is intentional — Vite handles transpilation.
- **`optimizeDeps.include`** in `vite.config.ts` lists `@microsoft/fabric-visuals`, `@microsoft/fabric-datagrid`, `@microsoft/fabric-visuals-core` — add any new Fabric packages there.
- **`@/`** resolves to `./src/` (both Vite and tsconfig paths).
- **The SDK never throws** — query failures return `data.status === "error"` with `data.error.message`. Check status before accessing `data.table`. Network errors come via the hook's `error` field.
- **Caching** is built-in (LRU cache). Pass `bypassCache: true` to `useSemanticModelQuery` for fresh fetches. Call `clearQueryCache("modelAlias")` or `clearQueryCache()` to reset.
- **Vite dev server** has a custom middleware plugin that sets `Access-Control-Allow-Private-Network: true` and handles LNA preflight — required when Fabric portal (HTTPS) embeds `http://localhost:5173`.
- **Browser must disable LNA checks** — see `.playwright-config.json` with `--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults,LocalNetworkAccessChecks`. Required for both manual and Playwright testing.
- **shadcn** (components.json) with `new-york` style, `neutral` base color, `lucide-react` icons.
- **framer-motion** used for animations (EmptyStatePreview, KPI cards, etc.).
- **AGENTS.md itself is NOT a skill** — it points to skill files in `.agents/skills/` for deep guidance on visuals, DAX, schema discovery, etc. Load them via the `skill` tool.

## Data flow

1. **Schema discovery** (`useModelSchema`) — runs `INFO.VIEW.MEASURES()` + `INFO.VIEW.COLUMNS()` via flat query exports in `src/queries/discovery/`
2. **Heuristic selection** (`schema-utils.ts`) — picks KPIs, primary measure, category column, trend column from discovered schema
3. **Dynamic query construction** (`dax-builder.ts`) — `buildTrendQuery(dimension, measure)`, `buildBreakdownQuery(...)`, etc. These are **not** static `.dax` files with factory functions; queries are assembled at runtime from model metadata
4. **Execute** via `useSemanticModelQuery({ connection, query })` — proxy communicates via postMessage with Fabric host (no direct HTTP)
5. **Map results** (`query-result-utils.ts`) — `mapTrendTable(table, dimension, measure)` calls `toDataTable(table, metadata)` to merge column metadata (displayName, format) into a `DataTable`
6. **Render** — pass `DataTable` to `VegaVisual` (via `spec` + `data` + `theme`) or `DataGrid`

## Query pattern (queries with static sources)

For queries that **don't need dynamic construction** (e.g., discovery queries), use the flat export pattern from `src/queries/discovery/`:
- `.dax` file imported with `?raw` suffix
- `.ts` file exports named constants (`connection`, `*Query`, `*ColumnMetadata`)
- Column metadata keys must match **exact output column names** from `npx fabric-app-data query` CLI output

For dynamic queries, use `dax-builder.ts` functions.

## Chat feature

A client-side Q&A panel (fixed floating bubble at bottom-right) lets users ask questions about their data in natural language. Intent matching is keyword-based against discovered schema — no external API required.

- **`src/lib/chat-intent.ts`** — `parseIntent(text, measures, columns)` → `{ type, measures, dimension, topN, chartType, label, confidence }`. Supports `kpi`, `trend`, `breakdown`, `detail`, `scatter`, and `custom` query types.
- **`src/lib/vega-spec-generator.ts`** — `generateSpec({ chartType, x, y, color, size })` → Vega-Lite `VisualizationSpec` for bar, line, area, scatter, donut charts.
- **`src/components/chat/ChatPanel.tsx`** — Floating button + slide-up panel with message history, suggested questions, and inline visual results.
- **`src/components/chat/ChatVisualResult.tsx`** — Renders KPI values, VegaVisual charts, or DataGrid based on the parsed intent, using the existing DAX builders and result mappers.

To extend: add new patterns to `parseIntent()` or plug in an LLM by replacing the intent parser while keeping the visual result rendering.

## Tests

- **Vitest + jsdom** with `@testing-library/react` and `@testing-library/jest-dom`
- Test files are co-located next to source: `*.spec.ts` / `*.spec.tsx`
- Setup: `src/test/setup.ts` (imports jest-dom matchers)

## Critical rules

1. **No mock/fake/hardcoded data** — all data from real Power BI semantic models via DAX
2. **No localStorage or in-memory storage** — fetch on demand
3. **Never guess column names** — run `npx fabric-app-data query` first, use exact output column names as metadata keys
4. **No unauthorized data sources** — never supplement user-provided data without explicit consent
5. **Don't ask user for schema** — use `INFO.VIEW.*` DAX functions to discover metadata
6. **Always validate in browser** after UI changes via Fabric portal embed (see `.agents/skills/app-validation/SKILL.md`)
7. **Local `.pbix` not supported** — only models published to Power BI Service