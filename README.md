# Fabric Data App

A production-ready starter template for building **Fabric Apps - Analytics** web applications that connect to Power BI semantic models published to Microsoft Fabric cloud service.

## Overview

This template provides a complete foundation for creating interactive data dashboards and analytics applications powered by Microsoft Fabric. It leverages:

- **React 19** + **Vite** for fast development and optimized builds
- **Tailwind CSS v4** for modern, utility-first styling
- **@microsoft/fabric-app-data** SDK for seamless Power BI semantic model integration
- **Rayfin** authentication for secure Fabric portal embedding
- **Dynamic DAX query construction** with automatic schema discovery
- **Vega-Lite** and **Fabric DataGrid** for rich visualizations
- **Type-safe** TypeScript throughout

## Features

### Core Capabilities
- 🚀 **Schema Discovery**: Automatic detection of tables, columns, and measures from Power BI semantic models
- 📊 **Auto-Generated Dashboards**: KPIs, trend charts, breakdown visualizations, and data grids
- 🔐 **Secure Authentication**: Rayfin + Fabric portal embedding (no standalone dev mode)
- 💬 **Natural Language Q&A**: Client-side chat interface for data exploration
- 🎨 **Responsive Design**: Mobile-first layout with dark/light mode support
- ⚡ **Performance**: Built-in LRU caching for query optimization

### Visual Components
- KPI cards with dynamic metrics
- Trend line charts with time intelligence
- Breakdown bar charts for categorical analysis
- Interactive data grids with sorting and filtering
- Custom Vega-Lite visual specifications

## Quick Start

### Prerequisites

- **Node.js v22+** - [Download](https://nodejs.org/)
- **Power BI Semantic Model** published to Fabric cloud service
- **Fabric Workspace** with appropriate permissions

### Installation

```bash
# Clone the repository
git clone <repository-url> <project-name>
cd <project-name>

# Install dependencies
npm install

# Start development server
npm run dev

# Open Fabric portal with dev mode
# Navigate to your workspace and append &devUri=http://localhost:5173
```

### Configuration

1. **Environment Variables**: Add your Fabric connection details to `rayfin/.env`
2. **Semantic Model**: Update `fabric.yaml` with your workspace and item IDs
3. **Generate Types**: Run `npm run build` to generate TypeScript definitions

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite development server |
| `npm run build` | Build for production |
| `npm run lint` | Run ESLint |
| `npm run test` | Run unit tests |
| `npm run test:watch` | Run tests in watch mode |
| `npx fabric-app-data query <alias>` | Test DAX queries against your model |

## Project Structure

```
src/
├── main.tsx                    # App entry point with auth + theme providers
├── App.tsx                     # Root component routing
├── components/
│   ├── auth-gate.component.tsx # Fabric portal authentication gate
│   ├── dashboard/              # Dashboard components (KPIs, charts, grids)
│   └── chat/                   # Natural language Q&A panel
├── hooks/
│   ├── use-auth.tsx            # Rayfin authentication hook
│   ├── use-semantic-model-query.ts  # DAX query execution hook
│   └── use-model-schema.ts     # Schema discovery and selection
├── lib/
│   ├── dax-builder.ts          # Dynamic DAX query builders
│   ├── schema-utils.ts         # Schema parsing and heuristics
│   └── query-result-utils.ts   # Result mapping utilities
├── queries/
│   ├── discovery/              # Schema discovery queries
│   └── dashboard/              # Vega-Lite visualization specs
└── services/
    └── rayfin-auth.service.ts  # Authentication service

.rayfin/                        # Rayfin deployment configuration
.agents/skills/                 # Domain-specific skill guides
```

## Development Workflow

### 1. Schema Discovery
The app automatically discovers your semantic model schema using `INFO.VIEW.*` DAX queries. This enables:
- Dynamic KPI selection based on available measures
- Automatic chart generation from column metadata
- Type-safe query construction

### 2. Customizing Visualizations
Modify Vega-Lite specs in `src/queries/dashboard/` or create custom ones using the `VegaVisual` component.

### 3. Adding New Queries
Use the `useSemanticModelQuery` hook with dynamic DAX builders:

```typescript
const { data, isLoading } = useSemanticModelQuery({
  connection: { semanticModel: 'your-model-name' },
  query: buildTrendQuery('dateColumn', 'revenueMeasure'),
});
```

### 4. Extending Authentication
The Rayfin authentication provider handles Fabric SSO. Custom auth flows can be added in `src/services/rayfin-auth.service.ts`.

## Production Deployment

### Building for Fabric
```bash
npm run build:fabric
```

This generates:
- Optimized static assets in `dist/`
- TypeScript definitions from your semantic model
- Production-ready bundle with code splitting

### Deployment Options
- **Fabric Portal Embedding**: Deploy to Fabric workspace (recommended)
- **Static Hosting**: Use Azure Static Web Apps, Vercel, or similar
- **Enterprise SSO**: Configure Rayfin for your identity provider

## Architecture Highlights

### Data Flow
1. **Authentication** → Rayfin validates user via Fabric SSO
2. **Schema Discovery** → `INFO.VIEW.MEASURES()` and `INFO.VIEW.COLUMNS()` queries
3. **Query Construction** → Dynamic DAX based on discovered schema
4. **Execution** → Proxy via `postMessage` to Fabric host
5. **Rendering** → Vega-Lite visuals and DataGrid components

### Critical Patterns
- **SDK Never Throws**: Check `data.status === 'error'` for query failures
- **Caching Built-in**: Use `bypassCache: true` for fresh data
- **LNA Bypass Required**: Browser must disable Local Network Access checks for localhost embedding

## Troubleshooting

### Common Issues

**"Cannot open outside Fabric portal"**
- This app only works when embedded in Fabric portal
- Add `&devUri=http://localhost:5173` to the Fabric URL during development

**"Query returned no data"**
- Verify semantic model connection in `fabric.yaml`
- Check that the model is published to Fabric cloud service (not local `.pbix`)

**LNA (Local Network Access) errors**
- Use Edge/Chrome with LNA flags disabled (see `.playwright-config.json`)
- Ensure Vite dev server middleware is configured

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

MIT License - see [LICENSE](LICENSE) for details.

## Support

- **Documentation**: See `[AGENTS.md](AGENTS.md)` for detailed agent guidance
- **Issues**: File issues on the GitHub repository
- **Skills**: Domain-specific guidance in `.agents/skills/`

---

**Built with Microsoft Fabric** | [Power BI](https://powerbi.microsoft.com/) | [Azure Fabric](https://learn.microsoft.com/fabric/)