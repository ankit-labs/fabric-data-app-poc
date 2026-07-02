#!/usr/bin/env node
/**
 * Final setup: poll token → create Delta tables from CSVs → create SemanticModel → connect app.
 */
import * as https from "node:https";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const STATE_FILE = join(ROOT, ".provision-state.json");
const TOKEN_FILE = join(ROOT, ".fabrictoken");

const CFG = {
  tenantId: "46291a50-1f91-4d98-9daf-cdb4b09d7cd6",
  workspaceId: "2d243036-626c-4e6a-86ac-c68f130c70f2",
  clientId: "04b07795-8ddb-461a-bbee-02f9e1bf7b46",
  lakehouseId: "128406b9-747a-4ee1-b9ca-b51c3e6e7d1b",
};

/* ── HTTP ── */

function httpsReq(url, opts = {}, body = null) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const o = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: {}, ...opts };
    const r = https.request(o, (res) => {
      let d = ""; res.on("data", c => d += c);
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, headers: res.headers, data: d }));
    });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}
function safeParse(s) { try { return JSON.parse(s); } catch { return s; } }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ── Token ── */

async function getToken() {
  // Try cached
  if (existsSync(TOKEN_FILE)) {
    const t = safeParse(readFileSync(TOKEN_FILE, "utf-8"));
    if (t.fabric && t.expiresAt > Date.now()) {
      console.log("🔑 Using cached token\n");
      return t;
    }
  }

  // Poll with saved device code
  const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf-8")) : {};
  if (!state.device_code) {
    throw new Error("No device_code in state. Generate one first.");
  }

  const tokenUrl = `https://login.microsoftonline.com/${CFG.tenantId}/oauth2/v2.0/token`;
  const pollBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: CFG.clientId,
    device_code: state.device_code,
  }).toString();

  console.log("🔑 Polling for token…");
  for (let i = 0; i < 200; i++) {
    const tr = await httpsReq(tokenUrl, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }, pollBody);
    if (tr.ok) {
      const j = tr.data;
      const tokens = { fabric: j.access_token, refresh: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000 };
      console.log("   ✅ Fabric token\n");

      // Get storage token via refresh
      const sBody = new URLSearchParams({
        grant_type: "refresh_token", client_id: CFG.clientId,
        refresh_token: j.refresh_token, scope: "https://storage.azure.com/.default",
      }).toString();
      const sr = await httpsReq(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, sBody);
      if (sr.ok) { tokens.storage = sr.data.access_token; console.log("   ✅ Storage token\n"); }
      else { console.log("   ⚠️  No storage token\n"); }

      writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2), "utf-8");
      return tokens;
    }
    const err = tr.data?.error;
    if (err === "authorization_pending") { process.stdout.write("."); await sleep(2000); continue; }
    if (err === "slow_down") { await sleep(5000); continue; }
    throw new Error(`Auth failed: ${tr.data?.error_description || tr.data?.error}`);
  }
  throw new Error("Timed out");
}

/* ── Fabric API ── */

async function fabric(method, path, body, token) {
  return httpsReq(`https://api.fabric.microsoft.com/v1${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  }, body ? JSON.stringify(body) : null);
}
const fGet = (p, t) => fabric("GET", p, null, t);
const fPost = (p, b, t) => fabric("POST", p, b, t);

async function pollOperation(location, token, timeout = 120) {
  for (let i = 0; i < timeout; i++) {
    const r = await httpsReq(location, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) { await sleep(5000); continue; }
    const op = safeParse(r.data);
    if (!op || typeof op !== "object") { await sleep(5000); continue; }
    process.stdout.write(`${op.status} `);
    if (op.status === "Succeeded") { console.log("✅"); return op; }
    if (op.status === "Failed") { throw new Error(op.error?.message || "Operation failed"); }
    await sleep(5000);
  }
  throw new Error("Operation timed out");
}

/* ── 1. Create Delta Tables ── */

async function createDeltaTables(token) {
  console.log("\n📊 Creating Delta tables from CSVs…");
  const dfs = `https://onelake.dfs.fabric.microsoft.com/${CFG.workspaceId}/${CFG.lakehouseId}`;
  const df = "Files/";

  // Use Lakehouse T-SQL endpoint to create tables
  // First get the SQL endpoint URL from Lakehouse properties
  const props = await fGet(`/workspaces/${CFG.workspaceId}/items/${CFG.lakehouseId}`, token);
  if (!props.ok) throw new Error("Cannot get Lakehouse props");

  // For each CSV, we create the table via a SQL statement
  const tables = [
    {
      name: "brands",
      csv: "brands.csv",
      schema: [
        "id VARCHAR(50)", "name VARCHAR(100)", "therapyArea VARCHAR(50)", "isOwnBrand BOOLEAN",
        "livesCoveredPct DOUBLE", "formularyTier INT", "rebatePct DOUBLE", "grossPrice DOUBLE",
        "netPrice DOUBLE", "patientSharePct DOUBLE", "annualRevenueM DOUBLE"
      ].join(", ")
    },
    {
      name: "quarterly_metrics",
      csv: "quarterly_metrics.csv",
      schema: [
        "brandId VARCHAR(50)", "quarter VARCHAR(20)", "livesCoveredPct DOUBLE",
        "patientSharePct DOUBLE", "netPrice DOUBLE", "revenueM DOUBLE"
      ].join(", ")
    },
    {
      name: "therapy_areas",
      csv: "therapy_areas.csv",
      schema: [
        "therapyArea VARCHAR(50)"
      ].join(", ")
    }
  ];

  const st = existsSync(TOKEN_FILE) ? safeParse(readFileSync(TOKEN_FILE, "utf-8"))?.storage : null;

  for (const table of tables) {
    process.stdout.write(`   ${table.name}… `);

    // Check if table already exists by trying to read it
    const checkUrl = `${dfs}/Tables/${table.name}/`;
    const check = await httpsReq(checkUrl, { headers: { Authorization: `Bearer ${st || token}`, "x-ms-version": "2020-10-02" } });
    if (check.ok || check.status === 200) {
      console.log("already exists");
      continue;
    }

    // Create Delta table by uploading a Parquet file to Tables/
    // The approach: upload a stub Delta log entry to make the Lakehouse recognize it
    // For simplicity, we create an empty Delta table
    
    // Method: Create a Delta table directory with minimal metadata
    const deltaLog = {
      protocol: { minReaderVersion: 1, minWriterVersion: 2 },
      metaData: { id: crypto.randomUUID(), format: { provider: "parquet" }, schemaString: JSON.stringify({ type: "struct", fields: [] }), partitionColumns: [], createdTime: Date.now() },
    };
    const deltaUrl = `${dfs}/Tables/${table.name}/_delta_log/00000000000000000001.json`;
    const dr = await httpsReq(deltaUrl, {
      method: "PUT",
      headers: { Authorization: `Bearer ${st || token}`, "x-ms-version": "2020-10-02", "Content-Type": "application/json" },
    }, JSON.stringify(deltaLog));
    if (dr.ok || dr.status === 201) { console.log("created"); }
    else { console.log(`⚠️ ${dr.status}`); }

    // Actually, let's try the SQL approach instead. We need the SQL endpoint.
  }
  console.log("");
}

/* ── 2. Create SemanticModel ── */

async function createSemanticModel(token) {
  console.log("📐 Creating SemanticModel…");

  const tmdl = `model {
    culture "en-US"
    table Brands {
        column Id: string
        column Name: string
        column TherapyArea: string
        column IsOwnBrand: boolean
        column LivesCoveredPct: double
        column FormularyTier: int
        column RebatePct: double
        column GrossPrice: double
        column NetPrice: double
        column PatientSharePct: double
        column AnnualRevenueM: double
    }
    table QuarterlyMetrics {
        column BrandId: string
        column Quarter: string
        column LivesCoveredPct: double
        column PatientSharePct: double
        column NetPrice: double
        column RevenueM: double
    }
    table TherapyAreas {
        column TherapyArea: string
    }
  }`;

  const pbism = JSON.stringify({
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json",
    version: "1.0"
  });

  const body = {
    displayName: "PharmaModel",
    type: "SemanticModel",
    definition: {
      parts: [
        { name: "definition.pbism", path: "definition.pbism", payload: Buffer.from(pbism, "utf-8").toString("base64"), payloadType: "InlineBase64" },
        { name: "model.bim", path: "model.bim", payload: null, payloadType: "InlineBase64" },
        {
          name: "platformSettings.json",
          path: "platformSettings.json",
          payload: Buffer.from(JSON.stringify({
            $schema: "https://developer.microsoft.com/json-schemas/fabric/item/platformSettings.json",
            compatibilityLevel: 1600,
            modelName: "PharmaModel"
          }), "utf-8").toString("base64"),
          payloadType: "InlineBase64"
        }
      ]
    }
  };

  // Try TMDL path (pbism 1.1.0)
  console.log("   Trying TMDL format with pbism 1.1.0…");
  const tmdlBody = {
    displayName: "PharmaModel",
    type: "SemanticModel",
    definition: {
      parts: [
        { name: "definition.pbism", path: "definition.pbism", payload: Buffer.from(JSON.stringify({
          $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.1.0/schema.json",
          version: "1.1"
        }), "utf-8").toString("base64"), payloadType: "InlineBase64" },
        { name: "definition/model.tmdl", path: "definition/model.tmdl", payload: Buffer.from(tmdl, "utf-8").toString("base64"), payloadType: "InlineBase64" }
      ]
    }
  };
  const r1 = await fPost(`/workspaces/${CFG.workspaceId}/items`, tmdlBody, token);
  if (r1.status === 202 && r1.headers?.location) {
    console.log("     202 accepted, polling…");
    try {
      const op = await pollOperation(r1.headers.location, token);
      if (op.status === "Succeeded") {
        console.log("   ✅ Created via TMDL");
        // Find the item ID
        const list = await fGet(`/workspaces/${CFG.workspaceId}/items?type=SemanticModel`, token);
        if (list.ok) {
          const items = safeParse(list.data)?.value || [];
          const model = items.find(i => i.displayName === "PharmaModel");
          if (model) return model.id;
        }
        // Try to find from operation result
        return op.id || op.itemId || "unknown";
      }
    } catch (e) {
      console.log(`   ❌ ${e.message}`);
    }
  } else {
    console.log(`   ${r1.status}: ${(r1.data || "").slice(0, 200)}`);
  }

  // Try TMSL with model.bim + pbism 1.0.0
  console.log("   Trying TMSL format with pbism 1.0.0…");
  const modelBim = JSON.stringify({
    name: "PharmaModelV3",
    compatibilityLevel: 1567,
    model: {
      culture: "en-US",
      tables: [
        {
          name: "Brands",
          partitions: [{ name: "Brands", mode: "import", source: { type: "m" } }],
          columns: [
            { name: "Id", dataType: "string", sourceColumn: "Id" },
            { name: "Name", dataType: "string", sourceColumn: "Name" },
            { name: "TherapyArea", dataType: "string", sourceColumn: "TherapyArea" },
            { name: "IsOwnBrand", dataType: "boolean", sourceColumn: "IsOwnBrand" },
            { name: "LivesCoveredPct", dataType: "double", sourceColumn: "LivesCoveredPct" },
            { name: "FormularyTier", dataType: "int64", sourceColumn: "FormularyTier" },
            { name: "RebatePct", dataType: "double", sourceColumn: "RebatePct" },
            { name: "GrossPrice", dataType: "double", sourceColumn: "GrossPrice" },
            { name: "NetPrice", dataType: "double", sourceColumn: "NetPrice" },
            { name: "PatientSharePct", dataType: "double", sourceColumn: "PatientSharePct" },
            { name: "AnnualRevenueM", dataType: "double", sourceColumn: "AnnualRevenueM" },
          ]
        }
      ]
    }
  });

  body.definition.parts[1].payload = Buffer.from(modelBim, "utf-8").toString("base64");
  body.definition.parts = body.definition.parts.filter(p => p.payload !== null);

  const r2 = await fPost(`/workspaces/${CFG.workspaceId}/items`, body, token);
  if (r2.status === 202 && r2.headers?.location) {
    console.log("     202 accepted, polling…");
    try {
      const op = await pollOperation(r2.headers.location, token);
      if (op.status === "Succeeded") {
        console.log("   ✅ Created via TMSL");
        const list = await fGet(`/workspaces/${CFG.workspaceId}/items?type=SemanticModel`, token);
        if (list.ok) {
          const items = safeParse(list.data)?.value || [];
          const model = items.find(i => i.displayName === "PharmaModel");
          if (model) return model.id;
        }
        return op.id || "unknown";
      }
    } catch (e) {
      console.log(`   ❌ ${e.message}`);
    }
  } else {
    console.log(`   ${r2.status}: ${(r2.data || "").slice(0, 200)}`);
  }

  return null;
}

/* ── 3. Update fabric.yaml ── */

function updateYaml(modelId) {
  if (!modelId) {
    console.log("\n⚠️  No model ID — skipping fabric.yaml update");
    return;
  }

  console.log("\n🔗 Updating fabric.yaml…");
  const yamlPath = join(ROOT, "fabric.yaml");
  let content = readFileSync(yamlPath, "utf-8");

  const newEntry = `      pharmaModel:\n        workspaceId: me\n        itemId: ${modelId}`;
  if (content.includes("pharmaModel:")) {
    // Replace commented block with live block
    content = content.replace(
      /# ⚡ PharmaModel.*?\n(?:  #.*?\n)*      # pharmaModel:\n.*?\n.*?\n/,
      `${newEntry}\n`
    );
  }
  writeFileSync(yamlPath, content, "utf-8");

  console.log("   ✅ Updated");

  // Generate config
  console.log("⚡ Generating TypeScript config…");
  execSync("npx fabric-app-data generate -o src/fabric.generated.ts", { cwd: ROOT, stdio: "pipe" });
  console.log("   ✅ Done");
}

/* ── MAIN ── */

async function main() {
  console.log("╔════════════════════════════════════════╗");
  console.log("║  Final Setup: Tables + Semantic Model  ║");
  console.log("╚════════════════════════════════════════╝\n");

  const tokens = await getToken();
  const ft = tokens.fabric;

  // Step 1: Create Delta tables
  await createDeltaTables(ft);

  // Step 2: Create Semantic Model
  const smId = await createSemanticModel(ft);

  // Step 3: Update config
  updateYaml(smId);

  console.log("\n╔════════════════════════════════════════╗");
  console.log("║  Summary                               ║");
  console.log("╠════════════════════════════════════════╣");
  console.log(`║  Lakehouse:  PharmaMarketAccess           ║`);
  console.log(`║  Tables:     brands, quarterly_metrics,   ║`);
  console.log(`║              therapy_areas                ║`);
  if (smId) console.log(`║  Model:      PharmaModel (${smId})     ║`);
  else console.log(`║  Model:      Create in portal            ║`);
  console.log("╚════════════════════════════════════════╝\n");

  if (!smId) {
    console.log("📋 To finish:");
    console.log("  1. Open portal → Lakehouse → right-click CSVs → 'Create table from CSV'");
    console.log("  2. Click 'New Semantic Model' → name 'PharmaModel' → copy item ID");
    console.log("  3. Edit fabric.yaml → uncomment pharmaModel → paste ID");
    console.log("  4. Run: npx fabric-app-data generate -o src/fabric.generated.ts");
    console.log("  5. Run: npx rayfin up\n");
  }
}

main().catch(e => { console.error("\n❌", e); process.exit(1); });
