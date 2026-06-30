---
name: fabric-app-development
description: >
  Comprehensive guide for building Fabric Apps that connect to live Power BI semantic models
  published to the Fabric cloud service. Covers project setup, authentication, schema discovery,
  dynamic DAX query construction, query execution, result mapping, visualization, and deployment.
---

# Fabric App Development with Live Semantic Models

This skill provides a complete approach for building React-based Fabric Apps that connect to **live Power BI semantic models published to the Fabric cloud service** (not local `.pbix` files). The app discovers schema automatically via `INFO.VIEW.*` DAX queries, auto-generates dashboards with KPIs/trend/breakdown/grid charts, and renders them with `VegaVisual` and `DataGrid`. Auth is via **Rayfin + Fabric portal embedding** — the app **only works inside the Fabric portal iframe**.

---

## 1. Project Setup & Configuration

### 1.1 Required Dependencies

```json
{
  "dependencies": {
    "@microsoft/fabric-app-data": "latest",
    "@microsoft/fabric-app-data-embed-client": "latest",
    "@microsoft/fabric-app-data-proxy": "latest",
    "@microsoft/fabric-datagrid": "latest",
    "@microsoft/fabric-visuals": "latest",
    "@microsoft/fabric-visuals-core": "latest",
    "@microsoft/rayfin-auth-provider-fabric": "latest",
    "@microsoft/rayfin-client": "latest",
    "react": "^19",
    "react-dom": "^19",
    "tailwindcss": "^4",
    "clsx": "^2",
    "tailwind-merge": "^3",
    "lucide-react": "latest",
    "framer-motion": "latest",
    "react-error-boundary": "latest"
  },
  "devDependencies": {
    "@microsoft/fabric-app-data-cli": "latest",
    "@microsoft/rayfin-cli": "latest",
    "vite": "latest",
    "typescript": "latest",
    "vitest": "latest",
    "@testing-library/react": "latest",
    "@testing-library/jest-dom": "latest"
  }
}
```

### 1.2 Critical Configuration Files

#### `fabric.yaml` — Semantic Model Connections
```yaml
activeProfile: default
profiles:
  default:
    semanticModels:
      yourModelAlias:
        workspaceId: <workspace-guid-or-me>
        itemId: <semantic-model-guid>
```
- **workspaceId**: Use `"me"` for personal workspace, or workspace GUID
- **itemId**: Semantic model (dataset) GUID from Power BI Service
- Run `npx fabric-app-data generate -o src/fabric.generated.ts` to create TypeScript config

#### `rayfin/rayfin.yml` — Deployment & Auth Config
```yaml
id: your-app-id
name: Your App Name
version: 1.0.0
services:
  auth:
    enabled: true
    fabric:
      enabled: true
    allowedRedirectUris:
      - http://localhost:5173
      - https://your-app.webapp.fabricapps.net
  staticHosting:
    enabled: true
    folder: dist
    buildCommand: npm run build:fabric
    indexDocument: index.html
```

#### `vite.config.ts` — LNA Headers & Aliases
```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";

const localNetworkAccessPlugin = {
  name: 'local-network-access-headers',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      if (req.method === 'OPTIONS' && req.headers['access-control-request-private-network']) {
        const origin = req.headers.origin || '*';
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
        res.statusCode = 204;
        res.end();
        return;
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), localNetworkAccessPlugin],
  resolve: { alias: { '@': '/src' } },
  optimizeDeps: {
    include: ['@microsoft/fabric-visuals', '@microsoft/fabric-datagrid', '@microsoft/fabric-visuals-core'],
  },
});
```

#### `.playwright-config.json` — Browser Flags for Fabric Embed
```json
{
  "browser": "msedge",
  "launchOptions": {
    "args": [
      "--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults,LocalNetworkAccessChecks"
    ]
  }
}
```
**Required** for both manual and Playwright testing when Fabric portal (HTTPS) embeds `http://localhost:5173`.

### 1.3 Environment Variables (`rayfin/.env`)
```bash
VITE_RAYFIN_API_URL=http://localhost:5168
VITE_RAYFIN_PUBLISHABLE_KEY=pk-...
VITE_FABRIC_WORKSPACE_ID=...
VITE_FABRIC_ITEM_ID=...
VITE_FABRIC_PORTAL_URL=https://app.fabric.microsoft.com
```
Run `npx rayfin env --framework vite` (via `predev`/`prebuild` scripts) to generate `.env.local`.

---

## 2. Authentication: Rayfin + Fabric Portal Embedding

### 2.1 Auth Architecture
- **RayfinClient** — Handles auth tokens, session management
- **Fabric Auth Provider** (`@microsoft/rayfin-auth-provider-fabric`) — Brokers auth via postMessage with Fabric host
- **AuthProvider** — React context provider that runs embedded auth handoff on mount
- **AuthGate** — Renders "Connecting to Fabric…" or "Can't open outside Fabric" notice

### 2.2 Key Implementation

**`src/services/rayfin-auth.service.ts`**
```typescript
import RayfinClient from "@microsoft/rayfin-client";
import { initEmbeddedAuth } from "@microsoft/rayfin-auth-provider-fabric";
import { getRayfinClient } from "@/lib/rayfin-client";

export function bootstrapAuth(): IAuthService {
  const client = getRayfinClient();
  const workspaceId = import.meta.env.VITE_FABRIC_WORKSPACE_ID;
  const projectId = import.meta.env.VITE_FABRIC_ITEM_ID;
  const fabricPortalUrl = import.meta.env.VITE_FABRIC_PORTAL_URL;

  const fabricOptions: FabricAuthOptions = {
    workspaceId,
    projectId,
    fabricPortalUrl,
    returnOrigin: window.location.origin,
  };

  return new RayfinAuthService(client, fabricOptions);
}

class RayfinAuthService implements IAuthService {
  async initEmbeddedAuth(): Promise<OpaqueSession | null> {
    return initEmbeddedAuth(this.client.auth, this.fabricOptions);
  }
}
```

**`src/hooks/use-auth.tsx`** — AuthProvider runs `initEmbeddedAuth()` once on mount:
- Inside Fabric iframe (`?fabricEmbedded=true`): acquires Rayfin session via postMessage
- Standalone: returns `null` immediately → AuthGate shows "not embedded" notice

**Critical**: The app **only works inside the Fabric portal iframe**. No standalone dev mode.

---

## 3. Schema Discovery: INFO.VIEW.* DAX Functions

### 3.1 Discovery Queries (Flat Export Pattern)

**`src/queries/discovery/measures.dax`**
```dax
EVALUATE
SELECTCOLUMNS(
    INFO.VIEW.MEASURES(),
    "Table", [Table],
    "Measure", [Name],
    "Format", [FormatString],
    "State", [State]
)
ORDER BY [Table], [Measure]
```

**`src/queries/discovery/columns.dax`**
```dax
EVALUATE
SELECTCOLUMNS(
    FILTER(
        INFO.VIEW.COLUMNS(),
        NOT [IsHidden]
            && [DataType] <> "Binary"
            && [DataType] <> "Unknown"
    ),
    "Table", [Table],
    "Column", [Name],
    "DataType", [DataType],
    "DataCategory", [DataCategory],
    "Format", [FormatString]
)
ORDER BY [Table], [Column]
```

**`src/queries/discovery/measures.ts`** (flat exports, not factory functions)
```typescript
import query from "./measures.dax?raw";
export const connection = "yourModelAlias";
export const measuresDiscoveryQuery = query;
export const measuresDiscoveryColumnMetadata: ColumnMetadataMap = {
  "[Table]": { name: "Table", displayName: "Table" },
  "[Measure]": { name: "Measure", displayName: "Measure" },
  "[Format]": { name: "Format", displayName: "Format" },
  "[State]": { name: "State", displayName: "State" },
};
```

### 3.2 Schema Parsing (`src/lib/schema-utils.ts`)

```typescript
export function parseMeasures(table: QueryTable): ModelMeasure[] { ... }
export function parseColumns(table: QueryTable): ModelColumn[] { ... }
```

**ModelMeasure** — `{ table, name, format?, state?, rawColumn?, aggregation? }`
**ModelColumn** — `{ table, name, dataType, dataCategory?, format?, isUnique? }`

### 3.3 Heuristic Dashboard Selection (`buildDashboardSelections`)

Automatically picks:
- **KPI Measures** — Top 4 by priority (Total Conditions, Procedures, Patients, Visits)
- **Primary Measure** — First KPI measure
- **Category Column** — `condition_source_value` or best-scored string column
- **Trend Column** — `condition_start_datetime` / `visit_start_datetime` or best date column
- **Detail Measures** — Top 3 measures for grid

Scoring uses `CATEGORY_HINTS` / `TREND_HINTS` arrays and column name patterns.

---

## 4. Dynamic DAX Query Construction (`src/lib/dax-builder.ts`)

Queries are **assembled at runtime** from model metadata — not static `.dax` files.

### 4.1 Core Builders

```typescript
// Single KPI value
buildKpiQuery(measure: ModelMeasure): string

// Time-series trend (area/line chart)
buildTrendQuery(dimension: ModelColumn, measure: ModelMeasure, topN = 24, dateRange?: DateRange): string

// Category breakdown (bar chart)
buildBreakdownQuery(dimension: ModelColumn, measure: ModelMeasure, topN = 10, dateRange?: DateRange): string

// Detail grid (multiple measures)
buildDetailQuery(dimension: ModelColumn, measures: ModelMeasure[], topN = 50, dateRange?: DateRange): string

// Scatter plot (two measures)
buildScatterQuery(xMeasure, yMeasure, dimension, topN = 50, dateRange?): string
```

### 4.2 Key Patterns

- **`measureRef()`** — Handles both model measures (`[MeasureName]`) and synthesized measures (`DISTINCTCOUNT(Table[Column])`)
- **`columnRef()`** — Properly escapes table names: `'Table'[Column]`
- **`dateFilterClause()`** — Generates `KEEPFILTERS(FILTER(ALL(Table), Column >= DATEVALUE("...") && ...))`
- **`SUMMARIZECOLUMNS`** with `KEEPFILTERS` for proper cross-filtering
- **`TOPN`** + `ORDER BY` for sorting

### 4.3 Date Range Integration
```typescript
const { range } = useDateRange(); // { preset, from, to }
const query = buildTrendQuery(dimension, measure, 24, range);
```

---

## 5. Query Execution: Fabric SDK + postMessage Proxy

### 5.1 FabricClient Singleton (`src/lib/fabric-client.ts`)
```typescript
import { SemanticModelMessageClient } from "@microsoft/fabric-app-data-embed-client";
import { FabricClient, EmbedFabricApiProxy } from "@microsoft/fabric-app-data";
import { fabricConfig } from "@/fabric.generated";

export function getFabricClient(): FabricClient {
  if (!_messageClient) _messageClient = new SemanticModelMessageClient();
  if (!_client) {
    const proxy = new EmbedFabricApiProxy(_messageClient);
    _client = new FabricClient({ proxy, ...fabricConfig });
  }
  return _client;
}
```
- **EmbedFabricApiProxy** — Communicates with Fabric host via postMessage (no direct HTTP)
- **fabricConfig** — Auto-generated from `fabric.yaml` with workspace/item IDs

### 5.2 React Hook (`src/hooks/use-semantic-model-query.ts`)
```typescript
export function useSemanticModelQuery(options: {
  connection: string;
  query: string;
  bypassCache?: boolean;
}): { data, isLoading, error, refetch }
```

**Critical SDK Behavior**:
- **Never throws** — Check `data.status === "success"` before accessing `data.table`
- **Errors** — `data.status === "error"` with `data.error.message`
- **Network errors** — Come via hook's `error` field
- **Caching** — Built-in LRU cache; pass `bypassCache: true` for fresh data
- **Cache clearing** — `clearQueryCache("modelAlias")` or `clearQueryCache()`

---

## 6. Result Mapping: QueryTable → DataTable

### 6.1 `toDataTable` (`src/lib/to-data-table.ts`)
```typescript
export function toDataTable(
  queryTable: QueryTable,
  columnMetadata: ColumnMetadataMap
): DataTable {
  const columns = queryTable.columns.map(col => 
    columnMetadata[col.name] ?? { name: col.name }
  );
  return { columns, rows: queryTable.rows };
}
```
- Merges raw SDK output with column metadata (displayName, format)
- Metadata keys must match **exact output column names** from `npx fabric-app-data query` CLI

### 6.2 Mapping Utilities (`src/lib/query-result-utils.ts`)
```typescript
mapScalarValue(table)                    // KPI: single value
mapTrendTable(table, dimension, measure) // Trend: Period + Value
mapBreakdownTable(table, dimension, measure) // Breakdown: Category + Value
mapDetailTable(table, dimension, measures)   // Grid: Dimension + M1, M2, M3
mapScatterTable(table, xMeasure, yMeasure, dimension) // Scatter: X, Y, Category
```

Each returns a `DataTable` compatible with `VegaVisual` and `DataGrid`.

---

## 7. Visualization: VegaVisual + DataGrid

### 7.1 VegaVisual Usage
```tsx
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";

const theme = useCssTheme();
const spec: VisualizationSpec = {
  mark: { type: "area", line: { strokeWidth: 2 }, color: { gradient: "vertical", stops: [...] } },
  encoding: {
    x: { field: "Period", type: "nominal", axis: { labelColor: "var(--color-muted-foreground)" } },
    y: { field: "Value", type: "quantitative", axis: { gridColor: "var(--color-border)" } },
  },
  config: { view: { stroke: null } },
  width: "container" as unknown as number,
  autosize: { type: "fit", contains: "padding" },
};

<VegaVisual spec={spec} data={dataTable} theme={theme} style={{ height: 300, width: "100%" }} />
```

### 7.2 DataGrid Usage
```tsx
import { DataGrid } from "@microsoft/fabric-datagrid";
import { useCssTheme } from "@microsoft/fabric-visuals";

const theme = useCssTheme();
<DataGrid data={gridData} theme={theme} />
```

### 7.3 ChartCard Wrapper
Consistent card container with header, expand/collapse, drill-through, info tooltip.

### 7.4 Theme Integration
- Use `useCssTheme()` for VegaVisual theme (auto light/dark)
- CSS custom properties in `global.css` for colors: `var(--color-primary)`, `var(--color-border)`, etc.
- Dark mode via `.dark` class on `<html>` (managed by `useAppTheme`)

---

## 8. Dashboard Auto-Generation

### 8.1 DashboardPage Flow (`src/components/dashboard/DashboardPage.tsx`)
```tsx
const { connection, measures, columns, selections, isLoading, error } = useModelSchema();

const { kpiMeasures, primaryMeasure, categoryColumn, trendColumn, detailMeasures } = selections;
const canChart = primaryMeasure && categoryColumn && trendColumn;

// Render sections:
<KpiCards connection={connection} measures={kpiMeasures} />
<TrendChart connection={connection} dimension={trendColumn} measure={primaryMeasure} />
<BreakdownChart connection={connection} dimension={categoryColumn} measure={primaryMeasure} />
<DetailGrid connection={connection} dimension={categoryColumn} measures={detailMeasures} />
<ChatPanel connection={connection} measures={measures} columns={columns} />
```

### 8.2 Loading/Empty/Error States
- **Loading**: `DashboardSkeleton` with animated placeholders matching content shape
- **Empty**: Centered muted message
- **Error**: Destructive-styled banner with error message

### 8.3 Responsive Grid
```tsx
<div className="grid gap-l xl:grid-cols-5">
  <TrendChart className="xl:col-span-3" />
  <BreakdownChart className="xl:col-span-2" />
</div>
```
- Constrain **dashboard wrapper** max-width, not individual charts
- Vary card spans for visual hierarchy

---

## 9. Natural Language Chat Feature

### 9.1 Intent Parser (`src/lib/chat-intent.ts`)
```typescript
parseIntent(text, measures, columns): ParsedIntent | null
// Returns: { type: "kpi"|"trend"|"breakdown"|"detail"|"scatter"|"custom", measures, dimension, topN, chartType, label, confidence }
```
- Keyword-based matching against discovered schema
- No external API required

### 9.2 Vega Spec Generator (`src/lib/vega-spec-generator.ts`)
```typescript
generateSpec({ chartType, x, y, color, size }): VisualizationSpec
// Supports: Bar Chart, Line Chart, Area Chart, Scatter Plot, Donut Chart
```

### 9.3 Chat Components
- **ChatPanel** — Floating button + slide-up panel with message history
- **ChatVisualResult** — Renders KPI, VegaVisual chart, or DataGrid based on intent
- **ChatMessage** — User/assistant message bubbles with suggested questions

### 9.4 Extension Points
- Add patterns to `parseIntent()` for new query types
- Replace intent parser with LLM while keeping visual result rendering

---

## 10. Testing & Validation

### 10.1 Unit Tests (Vitest + jsdom)
```bash
npm run test          # vitest run
npm run test:watch    # vitest watch mode
```
- Co-located `*.spec.ts` / `*.spec.tsx` files
- Mock `getFabricClient()` for offline testing
- Test hooks, utilities, parsing logic

### 10.2 Visual Validation in Fabric Portal
```bash
npm run test:fabric   # Opens Fabric portal via Playwright
```
- Uses `.playwright-config.json` with LNA-disabling Edge flags
- **Always validate in browser** after UI changes via Fabric portal embed

### 10.3 DAX Query Testing (CLI)
```bash
npx fabric-app-data query yourModelAlias --query '<DAX>'
```
- Tests against real model (identical pipeline to runtime)
- Use to verify column names for metadata keys
- Run before writing mapping code

---

## 11. Deployment

### 11.1 Build Process
```bash
npm run build:fabric
# Runs:
# 1. npx fabric-app-data generate -o src/fabric.generated.ts
# 2. tsc -b --noCheck (type-check without emit)
# 3. vite build
```

### 11.2 Rayfin Deploy
```bash
npx rayfin up staticapp deploy
```
- Uses `rayfin/rayfin.yml` config
- Builds via `npm run build:fabric`
- Deploys `dist/` folder to Fabric static hosting

### 11.3 Production URLs
- Add production URL to `allowedRedirectUris` in `rayfin/rayfin.yml`
- Update `VITE_FABRIC_PORTAL_URL` if needed

---

## 12. Critical Rules & Best Practices

| Rule | Description |
|------|-------------|
| **No mock data** | All data from real Power BI semantic models via DAX |
| **No localStorage** | Fetch on demand; no in-memory storage |
| **Never guess columns** | Run `npx fabric-app-data query` first; use exact output names |
| **No unauthorized sources** | Never supplement user data without consent |
| **Discover, don't ask** | Use `INFO.VIEW.*` DAX functions for metadata |
| **Validate in browser** | Always test via Fabric portal embed after UI changes |
| **No local .pbix** | Only models published to Power BI Service |

### 12.1 Common Pitfalls
1. **Column name mismatch** — Metadata keys must match exact DAX output (including brackets: `[Column]`)
2. **LNA errors** — Missing `Access-Control-Allow-Private-Network` header or browser flags
3. **Auth failures** — Missing env vars, wrong workspace/item IDs, not running in Fabric iframe
4. **Cache stale data** — Use `bypassCache: true` or `clearQueryCache()` when needed
5. **Theme issues** — Hardcoded colors instead of CSS custom properties

### 12.2 Performance Tips
- SDK has built-in LRU caching — leverage it
- Use `TOPN` in DAX to limit rows returned
- `SUMMARIZECOLUMNS` with `KEEPFILTERS` for efficient cross-filtering
- Constrain dashboard wrapper width, not individual charts

---

## 13. Quick Reference Commands

```bash
# Development
npm run dev                    # Start dev server (with rayfin env)
npm run build                  # Build for production
npm run build:fabric           # Build for Fabric deployment

# Testing
npm run test                   # Unit tests
npm run test:watch             # Watch mode
npm run test:fabric            # Visual validation in Fabric portal

# DAX Testing
npx fabric-app-data query omopModel --query 'EVALUATE INFO.VIEW.MEASURES()'

# Schema Generation
npx fabric-app-data generate -o src/fabric.generated.ts

# Rayfin
npx rayfin up                  # Start local services
npx rayfin env --framework vite # Generate .env.local
npx rayfin up staticapp deploy # Deploy to Fabric

# Cache
clearQueryCache()              # Clear all (in browser console)
clearQueryCache("modelAlias")  # Clear specific model
```

---

## 14. File Structure Summary

```
├── fabric.yaml                    # Semantic model connections
├── rayfin/rayfin.yml              # Deployment & auth config
├── vite.config.ts                 # LNA headers, aliases, optimizeDeps
├── .playwright-config.json        # Edge flags for Fabric embed
├── src/
│   ├── main.tsx                   # Auth + Theme + ErrorBoundary + App
│   ├── App.tsx                    # → DashboardPage
│   ├── fabric.generated.ts        # AUTO-GENERATED from fabric.yaml
│   ├── global.css                 # Tailwind v4 @theme tokens
│   ├── components/
│   │   ├── auth-gate.component.tsx
│   │   ├── dashboard/             # KpiCards, TrendChart, BreakdownChart, DetailGrid, ChartCard
│   │   └── chat/                  # ChatPanel, ChatVisualResult, ChatMessage
│   ├── hooks/
│   │   ├── use-auth.tsx / auth.context.ts
│   │   ├── use-theme.ts / theme.context.ts
│   │   ├── use-semantic-model-query.ts
│   │   └── use-model-schema.ts
│   ├── lib/
│   │   ├── dax-builder.ts         # Dynamic DAX builders
│   │   ├── query-result-utils.ts  # QueryTable → DataTable mappers
│   │   ├── to-data-table.ts       # Column metadata merger
│   │   ├── schema-utils.ts        # Parsing + heuristic selection
│   │   ├── fabric-client.ts       # FabricClient singleton
│   │   ├── chat-intent.ts         # Keyword intent parser
│   │   ├── vega-spec-generator.ts # Vega-Lite spec generator
│   │   └── utils.ts               # cn() = clsx + tailwind-merge
│   ├── queries/
│   │   ├── discovery/             # INFO.VIEW.MEASURES/COLUMNS (flat exports)
│   │   ├── poc/                   # INFO.TABLES
│   │   └── dashboard/             # Vega-Lite .json specs
│   ├── services/rayfin-auth.service.ts
│   └── test/setup.ts
```

---

This approach enables building production-ready Fabric Apps that auto-discover schema, generate dashboards dynamically, and provide natural language querying — all against live Power BI semantic models in the Fabric cloud.