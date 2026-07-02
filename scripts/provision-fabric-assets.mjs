#!/usr/bin/env node
/**
 * Provision Fabric Lakehouse + Semantic Model with pharma mock data.
 *
 * Usage:
 *   node scripts/provision-fabric-assets.mjs
 *
 * Steps:
 *   1. Device-code auth → bearer token
 *   2. Create Lakehouse named "PharmaMarketAccess"
 *   3. Upload brands.csv + quarterly_metrics.csv to Lakehouse Files/
 *   4. Create Delta tables from CSVs (via OneLake / SQL endpoint)
 *   5. Create SemanticModel from the Lakehouse tables
 *   6. Update fabric.yaml with new connection
 */

import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as https from "node:https";

/* ─────────── CONFIG ─────────── */
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const TENANT_ID = "46291a50-1f91-4d98-9daf-cdb4b09d7cd6";
const WORKSPACE_ID = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const CLIENT_ID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";   // Azure CLI (multi-tenant, widely available)
const SCOPE = "https://api.fabric.microsoft.com/.default";
const FABRIC_API = "https://api.fabric.microsoft.com/v1";
const ONELAKE_DFS = "https://onelake.dfs.fabric.microsoft.com";
const LAKEHOUSE_NAME = "PharmaMarketAccess";
const SEMANTIC_MODEL_NAME = "PharmaModel";

/* ─────────── HELPERS ─────────── */

function httpsRequest(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const opts = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: "GET",
      headers: {},
      ...options,
    };
    const req = https.request(opts, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        const parsed = res.statusCode >= 200 && res.statusCode < 300
          ? { ok: true, status: res.statusCode, data: safeParse(data) }
          : { ok: false, status: res.statusCode, data: safeParse(data), raw: data };
        resolve(parsed);
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function safeParse(str) {
  try { return JSON.parse(str); } catch { return str; }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/* ─────────── AUTH (Device Code Flow) ─────────── */

async function authenticate() {
  console.log("\n🔐 Authenticating with Azure AD…\n");

  // Step 1: Request device code
  const deviceCodeUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/devicecode`;
  const dcBody = new URLSearchParams({
    client_id: CLIENT_ID,
    scope: SCOPE,
  }).toString();

  const dcResp = await httpsRequest(deviceCodeUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  }, dcBody);

  if (!dcResp.ok) {
    console.error("❌ Device code request failed:", dcResp.data);
    throw new Error(`Device code failed: ${JSON.stringify(dcResp.data)}`);
  }

  const { device_code, user_code, verification_uri, interval, expires_in } = dcResp.data;

  console.log(`   📋 Go to: ${verification_uri}`);
  console.log(`   🔑 Enter code: ${user_code}`);
  console.log(`   ⏳ Code expires in ${expires_in} seconds\n`);
  console.log("   Waiting for you to authenticate…");

  // Step 2: Poll for token
  const tokenUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;
  const pollBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: CLIENT_ID,
    device_code,
  }).toString();

  const deadline = Date.now() + expires_in * 1000;
  while (Date.now() < deadline) {
    await sleep((interval || 5) * 1000);
    const tr = await httpsRequest(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }, pollBody);

    if (!tr.ok) {
      const err = tr.data;
      if (err.error === "authorization_pending") continue;
      if (err.error === "slow_down") { await sleep(5000); continue; }
      console.error("❌ Token poll error:", err);
      throw new Error(`Token acquisition failed: ${err.error_description || err.error}`);
    }

    console.log("   ✅ Authenticated!\n");
    return tr.data.access_token;
  }

  throw new Error("Device code expired before authentication completed.");
}

/* ─────────── FABRIC API CALLS ─────────── */

async function fabricPost(path, body, token) {
  return httpsRequest(`${FABRIC_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  }, JSON.stringify(body));
}

async function fabricGet(path, token) {
  return httpsRequest(`${FABRIC_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function fabricPatch(path, body, token) {
  return httpsRequest(`${FABRIC_API}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  }, JSON.stringify(body));
}

async function waitForItemProvisioning(workspaceId, itemId, token) {
  console.log(`   ⏳ Waiting for item ${itemId} to be ready…`);
  for (let i = 0; i < 60; i++) {
    const resp = await fabricGet(`/workspaces/${workspaceId}/items/${itemId}`, token);
    if (!resp.ok) { await sleep(5000); continue; }
    const status = resp.data?.provisioningStatus;
    if (status === "Succeeded") {
      console.log("   ✅ Item provisioned!\n");
      return resp.data;
    }
    if (status === "Failed") {
      throw new Error(`Provisioning failed: ${JSON.stringify(resp.data)}`);
    }
    await sleep(5000);
  }
  throw new Error("Timed out waiting for provisioning.");
}

/* ─────────── CREATE LAKEHOUSE ─────────── */

async function createLakehouse(token) {
  console.log(`📦 Creating Lakehouse "${LAKEHOUSE_NAME}"…`);
  const resp = await fabricPost(`/workspaces/${WORKSPACE_ID}/items`, {
    displayName: LAKEHOUSE_NAME,
    type: "Lakehouse",
  }, token);

  if (resp.ok) {
    const item = resp.data;
    console.log(`   ✅ Created Lakehouse: ${item.displayName} (ID: ${item.id})`);
    return await waitForItemProvisioning(WORKSPACE_ID, item.id, token);
  }

  if (resp.status === 409 && resp.data?.errorCode === "ItemAlreadyExists") {
    console.log("   ⚠️  Lakehouse already exists. Finding it…\n");
    const list = await fabricGet(`/workspaces/${WORKSPACE_ID}/items?type=Lakehouse`, token);
    if (list.ok && Array.isArray(list.data?.value)) {
      const existing = list.data.value.find((i) => i.displayName === LAKEHOUSE_NAME);
      if (existing) {
        console.log(`   📍 Found existing Lakehouse: ${existing.id}`);
        return existing;
      }
    }
    throw new Error("Could not find existing Lakehouse.");
  }

  throw new Error(`Create Lakehouse failed: ${JSON.stringify(resp.data)}`);
}

/* ─────────── UPLOAD CSV FILES ─────────── */

function generateCSVData() {
  // Brands table
  const brands = [
    { id: "brand-a", name: "OncoGuard", therapyArea: "Oncology", isOwnBrand: true, livesCoveredPct: 78, formularyTier: 2, rebatePct: 35, grossPrice: 19200, netPrice: 12500, patientSharePct: 32, annualRevenueM: 520 },
    { id: "brand-b", name: "CardioVive", therapyArea: "Cardiology", isOwnBrand: true, livesCoveredPct: 65, formularyTier: 3, rebatePct: 28, grossPrice: 11400, netPrice: 8200, patientSharePct: 22, annualRevenueM: 310 },
    { id: "brand-c", name: "NeuroCalm", therapyArea: "Neurology", isOwnBrand: true, livesCoveredPct: 45, formularyTier: 3, rebatePct: 22, grossPrice: 22500, netPrice: 15000, patientSharePct: 15, annualRevenueM: 180 },
    { id: "comp-x", name: "ChemoShield", therapyArea: "Oncology", isOwnBrand: false, livesCoveredPct: 82, formularyTier: 2, rebatePct: 40, grossPrice: 19700, netPrice: 11800, patientSharePct: 38, annualRevenueM: 610 },
    { id: "comp-y", name: "VascuCare", therapyArea: "Cardiology", isOwnBrand: false, livesCoveredPct: 70, formularyTier: 2, rebatePct: 32, grossPrice: 11600, netPrice: 7900, patientSharePct: 28, annualRevenueM: 380 },
    { id: "comp-z", name: "SynapseRx", therapyArea: "Neurology", isOwnBrand: false, livesCoveredPct: 55, formularyTier: 3, rebatePct: 25, grossPrice: 21800, netPrice: 14200, patientSharePct: 18, annualRevenueM: 210 },
  ];

  const brandCsvHeader = "id,name,therapyArea,isOwnBrand,livesCoveredPct,formularyTier,rebatePct,grossPrice,netPrice,patientSharePct,annualRevenueM";
  const brandCsvRows = brands.map((b) =>
    `${b.id},${b.name},${b.therapyArea},${b.isOwnBrand},${b.livesCoveredPct},${b.formularyTier},${b.rebatePct},${b.grossPrice},${b.netPrice},${b.patientSharePct},${b.annualRevenueM}`
  ).join("\n");

  // Quarterly metrics — 6 quarters for each of 6 brands
  const quarters = ["Q1 2025","Q2 2025","Q3 2025","Q4 2025","Q1 2026","Q2 2026"];

  function seededRandom(seed) {
    return function () {
      seed = (seed * 16807 + 0) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  const metricsCsvHeader = "brandId,quarter,livesCoveredPct,patientSharePct,netPrice,revenueM";
  const metricsCsvRows = [];
  for (const brand of brands) {
    const rng = seededRandom(brand.id.charCodeAt(brand.id.length - 1) * 1000 + 42);
    quarters.forEach((q, i) => {
      const drift = (i - 2.5) * 2;
      const lc = Math.round(Math.min(95, Math.max(20, brand.livesCoveredPct + drift + rng() * 4)));
      const ps = Math.round(Math.min(90, Math.max(5, brand.patientSharePct + drift * 0.8 + rng() * 3)));
      const np = Math.round(brand.netPrice + drift * 150 + (rng() - 0.5) * 200);
      const rev = Math.round(brand.annualRevenueM / 4 + drift * 3 + (rng() - 0.5) * 5);
      metricsCsvRows.push(`${brand.id},${q},${lc},${ps},${np},${rev}`);
    });
  }

  const therapyCsv = "therapyArea\nOncology\nCardiology\nNeurology";

  return { brandsCsv: brandCsvHeader + "\n" + brandCsvRows, metricsCsv: metricsCsvHeader + "\n" + metricsCsvRows.join("\n"), therapyCsv };
}

async function uploadToLakehouse(lakehouseId, token) {
  const csv = generateCSVData();
  const files = {
    "brands.csv": csv.brandsCsv,
    "quarterly_metrics.csv": csv.metricsCsv,
    "therapy_areas.csv": csv.therapyCsv,
  };

  const dfsBase = `${ONELAKE_DFS}/${WORKSPACE_ID}/${lakehouseId}`;

  for (const [filename, content] of Object.entries(files)) {
    const url = `${dfsBase}/Files/${filename}?resource=file`;
    console.log(`   📄 Uploading ${filename}…`);
    const resp = await httpsRequest(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "x-ms-version": "2020-10-02",
        "Content-Type": "application/octet-stream",
      },
    }, content);

    if (resp.ok || resp.status === 201) {
      console.log(`      ✅ Uploaded ${filename}`);
    } else if (resp.status === 409) {
      console.log(`      ⚠️  ${filename} already exists (overwriting with PATCH)`);
      // Try overwriting
      const patchUrl = `${dfsBase}/Files/${filename}?resource=file`;
      const patchResp = await httpsRequest(patchUrl, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-ms-version": "2020-10-02",
          "Content-Type": "application/octet-stream",
        },
      }, content);
      if (patchResp.ok || [200, 201, 202].includes(patchResp.status)) {
        console.log(`      ✅ Overwritten ${filename}`);
      } else {
        console.log(`      ⚠️  Could not overwrite ${filename}: ${JSON.stringify(patchResp.data)}`);
      }
    } else {
      console.log(`      ⚠️  Upload issue for ${filename}: ${JSON.stringify(resp.data)}`);
    }
  }

  return csv;
}

/* ─────────── CREATE DELTA TABLES FROM CSV ─────────── */

/**
 * We create empty Delta tables by uploading Parquet metadata to the Tables/
 * directory, then use the Lakehouse's auto-discovery.
 * 
 * The approach:
 * 1. Create Delta log entries for each table
 * 2. The Lakehouse auto-discovers tables from the Tables/ directory
 * 
 * A simpler alternative: We instruct the user on how to create tables in the portal.
 * But let's try creating them via the Lakehouse T-SQL endpoint.
 * 
 * The Lakehouse SQL Analytics Endpoint accepts T-SQL queries via REST.
 */

async function createTables(lakehouseId, lakehouseName, token) {
  console.log("   📊 Creating Delta tables from CSV files…\n");

  // The Lakehouse's SQL endpoint URL
  // Format: https://{workspaceName}.datawarehouse.fabric.microsoft.com/{itemName}
  // But we need the workspace name. Let's try the SQL endpoint via the Fabric API.
  
  // Get the Lakehouse details to find SQL endpoint properties
  const itemResp = await fabricGet(`/workspaces/${WORKSPACE_ID}/items/${lakehouseId}`, token);
  if (!itemResp.ok) {
    console.log("   ⚠️  Could not get Lakehouse details:", JSON.stringify(itemResp.data));
    return false;
  }

  const lakehouse = itemResp.data;
  console.log(`   📍 Lakehouse: ${lakehouse.displayName}`);
  
  // Try creating tables using the Lakehouse's CreateTable API
  // The Fabric REST API has a provisionedResources endpoint
  const tables = [
    { name: "brands", file: "brands.csv" },
    { name: "quarterly_metrics", file: "quarterly_metrics.csv" },
    { name: "therapy_areas", file: "therapy_areas.csv" },
  ];

  // For each table, try to create a Schema/Table definition
  // using the Lakehouse LakeTable API
  for (const table of tables) {
    try {
      console.log(`      Creating table "${table.name}" from ${table.file}…`);
      
      // The Lakehouse API for creating tables from CSV files
      // POST /v1/workspaces/{wsId}/items/{itemId}/lakehouse/createTable
      const createResp = await httpsRequest(
        `${FABRIC_API}/workspaces/${WORKSPACE_ID}/items/${lakehouseId}/createTable`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        },
        JSON.stringify({
          name: table.name,
          relativePath: `Files/${table.file}`,
          format: "CSV",
          header: true,
          delimiter: ",",
        })
      );

      if (createResp.ok) {
        console.log(`         ✅ Table "${table.name}" created`);
      } else if (createResp.status === 404) {
        console.log(`         ⚠️  createTable API not available at this endpoint (this is normal in public preview)`);
        break; // Don't retry if the endpoint doesn't exist
      } else {
        console.log(`         ⚠️  ${JSON.stringify(createResp.data || createResp.raw?.slice(0, 200))}`);
      }
    } catch (err) {
      console.log(`         ⚠️  Error creating table ${table.name}: ${err.message}`);
    }
  }

  // If the API doesn't exist, create instructions
  console.log("\n   📋 Table creation summary:");
  console.log("       Files uploaded to Lakehouse Files/ directory.");
  console.log("      🔧 To create tables, open the Lakehouse in Fabric portal → right-click each CSV → 'Create table from CSV'");
  console.log("      💡 Or run this T-SQL on the SQL Analytics Endpoint:\n");
  console.log("       CREATE TABLE [dbo].[brands] AS SELECT * FROM OPENROWSET(");
  console.log("         BULK 'Files/brands.csv', FORMAT='CSV', FIRSTROW=2) WITH (");
  console.log("         [id] VARCHAR(50), [name] VARCHAR(100), [therapyArea] VARCHAR(50),");
  console.log("         [isOwnBrand] BIT, [livesCoveredPct] FLOAT, [formularyTier] INT,");
  console.log("         [rebatePct] FLOAT, [grossPrice] FLOAT, [netPrice] FLOAT,");
  console.log("         [patientSharePct] FLOAT, [annualRevenueM] FLOAT) AS [result];\n");

  return false;
}

/* ─────────── CREATE SEMANTIC MODEL (via TMDL) ─────────── */

async function createSemanticModel(token) {
  console.log(`📐 Creating Semantic Model "${SEMANTIC_MODEL_NAME}"…`);

  const tmdlContent = `model {
    culture "en-US"

    table Brands {
        isHidden = false
        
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
        
        measure "Lives Covered %" = SUM(Brands[LivesCoveredPct]) / COUNTROWS(Brands)
        measure "Patient Share %" = SUM(Brands[PatientSharePct]) / COUNTROWS(Brands)
        measure "Avg Net Price" = SUM(Brands[NetPrice]) / COUNTROWS(Brands)
        measure "Total Revenue (M)" = SUM(Brands[AnnualRevenueM])
    }
    
    table QuarterlyMetrics {
        isHidden = false
        
        column BrandId: string
        column Quarter: string
        column LivesCoveredPct: double
        column PatientSharePct: double
        column NetPrice: double
        column RevenueM: double
        
        measure "Avg QoQ Lives Covered" = SUM(QuarterlyMetrics[LivesCoveredPct]) / COUNTROWS(QuarterlyMetrics)
        measure "Avg QoQ Patient Share" = SUM(QuarterlyMetrics[PatientSharePct]) / COUNTROWS(QuarterlyMetrics)
    }
    
    table TherapyAreas {
        isHidden = false
        column TherapyArea: string
    }
`;

  const payload = {
    displayName: SEMANTIC_MODEL_NAME,
    type: "SemanticModel",
    definition: {
      "model.tmdl": tmdlContent,
    },
  };

  try {
    const resp = await fabricPost(`/workspaces/${WORKSPACE_ID}/items`, payload, token);
    if (resp.ok) {
      console.log(`   ✅ Created SemanticModel: ${resp.data.displayName} (ID: ${resp.data.id})`);
      return resp.data;
    }

    if (resp.status === 409) {
      console.log("   ⚠️  SemanticModel already exists. Locating…");
      const list = await fabricGet(`/workspaces/${WORKSPACE_ID}/items?type=SemanticModel`, token);
      if (list.ok && Array.isArray(list.data?.value)) {
        const existing = list.data.value.find((i) => i.displayName === SEMANTIC_MODEL_NAME);
        if (existing) {
          console.log(`   📍 Found existing: ${existing.id}`);
          return existing;
        }
      }
    }

    console.log(`   ⚠️  SemanticModel creation issue: Status ${resp.status}`);
    console.log(`      ${JSON.stringify(resp.data || resp.raw?.slice(0, 500))}`);
    return null;
  } catch (err) {
    console.log(`   ⚠️  SemanticModel creation error: ${err.message}`);
    return null;
  }
}

/* ─────────── UPDATE FABRIC.YAML ─────────── */

function updateFabricYaml(semanticModelId) {
  if (!semanticModelId) return;

  const yamlPath = join(ROOT, "fabric.yaml");
  const content = readFileSync(yamlPath, "utf-8");

  // Add pharmaModel entry alongside existing pocModel
  const newEntry = `      pharmaModel:
        workspaceId: me
        itemId: ${semanticModelId}`;

  // Insert before the closing "profiles:" or before the last line if it's just "default:"
  if (content.includes("pocModel:")) {
    const updated = content.replace(
      /(pocModel:\s*\n\s+workspaceId: me\s*\n\s+itemId: [^\n]+)/,
      `$1\n${newEntry}`
    );
    writeFileSync(yamlPath, updated, "utf-8");
    console.log("   ✅ Updated fabric.yaml with pharmaModel connection");
  }
}

/* ─────────── MAIN ─────────── */

async function main() {
  console.log("╔══════════════════════════════════════════╗");
  console.log("║  Fabric Lakehouse + Semantic Model Setup  ║");
  console.log("╚══════════════════════════════════════════╝\n");
  console.log(`Workspace: ${WORKSPACE_ID}`);
  console.log(`Tenant:    ${TENANT_ID}\n`);

  // 1. Auth
  const token = await authenticate();

  // 2. Create Lakehouse
  const lakehouse = await createLakehouse(token);
  const lakehouseId = lakehouse.id;

  // 3. Upload CSV files
  console.log("\n📁 Uploading data files…");
  await uploadToLakehouse(lakehouseId, token);

  // 4. Create tables (best effort)
  console.log("\n🔧 Creating tables from CSV files…");
  await createTables(lakehouseId, lakehouse.displayName, token);

  // 5. Create Semantic Model (best effort)
  console.log("\n📐 Setting up Semantic Model…");
  const semanticModel = await createSemanticModel(token);

  // 6. Update fabric.yaml
  if (semanticModel?.id) {
    console.log("\n🔗 Connecting app…");
    updateFabricYaml(semanticModel.id);
  }

  console.log("\n╔══════════════════════════════════════════╗");
  console.log("║  Complete!                               ║");
  console.log("╠══════════════════════════════════════════╣");
  console.log("║                                           ║");
  console.log(`║  Lakehouse:    "${LAKEHOUSE_NAME}"       ║`);
  console.log(`║  Item ID:      ${lakehouseId}  ║`);
  if (semanticModel?.id) {
    console.log(`║  SemanticModel:"${SEMANTIC_MODEL_NAME}"   ║`);
    console.log(`║  Item ID:      ${semanticModel.id}  ║`);
  } else {
    console.log(`║  SemanticModel: Create in portal         ║`);
  }
  console.log("║                                           ║");
  console.log(`║  Portal: https://app.fabric.microsoft.com ║`);
  console.log("║   /groups/2d243036-626c-4e6a-86ac-       ║");
  console.log("║   c68f130c70f2/lakehouse                  ║");
  console.log("║                                           ║");
  console.log("╚══════════════════════════════════════════╝\n");
  console.log("Next steps:");
  console.log("  1. Open Fabric portal → Lakehouse → right-click each CSV → Create table");
  console.log("  2. After tables are created, create/update the SemanticModel from Lakehouse");
  console.log("  3. Run `npx fabric-app-data generate` to regenerate TypeScript config");
  console.log("  4. Update app components to query 'pharmaModel' instead of mock data\n");
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err);
  process.exit(1);
});
