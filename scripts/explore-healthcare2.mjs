#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

/* ─── Fabric API helpers ─── */

function fabricGet(path) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1${path}`);
    https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${t.fabric}` } }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ status: res.statusCode, data: tryParse(d) }));
    }).on("error", e => resolve({ error: e.message }));
  });
}

function tryParse(s) { try { return JSON.parse(s); } catch { return s; } }

/* ─── Main ─── */

async function main() {
  // Get all items
  const itemsResp = await fabricGet(`/workspaces/${wsId}/items`);
  if (!itemsResp.status || itemsResp.status >= 400) {
    console.log("Error listing items:", itemsResp.status, JSON.stringify(itemsResp.data).slice(0, 200));
    return;
  }
  const items = itemsResp.data.value || [];

  // Focus on healthcare
  const healthLakehouses = items.filter(i => i.type === "Lakehouse" && i.displayName.startsWith("healthcare1"));
  const healthModel = items.find(i => i.type === "SemanticModel" && i.displayName.startsWith("healthcare1"));

  console.log(`Healthcare solution has ${healthLakehouses.length} Lakehouses and 1 SemanticModel\n`);

  // Check gold_omop lakehouse tables via the Fabric Lakehouse API
  const gold = healthLakehouses.find(l => l.displayName.includes("gold_omop"));
  if (gold) {
    console.log(`╔══════════════════════════════════════════════╗`);
    console.log(`║  ${gold.displayName}`);
    console.log(`║  ID: ${gold.id}`);
    console.log(`╠══════════════════════════════════════════════╣`);

    // Get Lakehouse properties via Fabric API
    const props = await fabricGet(`/workspaces/${wsId}/items/${gold.id}/lakehouse`);
    console.log(`║  Properties: ${JSON.stringify(props.data, null, 2).slice(0, 500)}`);
    
    // Try listing tables via Lakehouse tables API
    const tables = await fabricGet(`/workspaces/${wsId}/items/${gold.id}/tables`);
    console.log(`║  Tables API: ${JSON.stringify(tables.data, null, 2).slice(0, 500)}`);
    console.log(`╚══════════════════════════════════════════════╝`);
  }

  // Check the semantic model
  if (healthModel) {
    console.log(`\n╔══════════════════════════════════════════════╗`);
    console.log(`║  📐 ${healthModel.displayName}`);
    console.log(`║  ID: ${healthModel.id}`);
    console.log(`╠══════════════════════════════════════════════╣`);

    // Get model definition
    const def = await fabricGet(`/workspaces/${wsId}/items/${healthModel.id}/getDefinition`);
    console.log(`║  Definition: ${JSON.stringify(def.data, null, 2).slice(0, 1000)}`);
    console.log(`╚══════════════════════════════════════════════╝`);
  }

  // Check bronze lakehouse for raw data
  const bronze = healthLakehouses.find(l => l.displayName.includes("bronze"));
  if (bronze) {
    console.log(`\n╔══════════════════════════════════════════════╗`);
    console.log(`║  ${bronze.displayName}`);
    console.log(`║  ID: ${bronze.id}`);
    console.log(`╠══════════════════════════════════════════════╣`);
    const props = await fabricGet(`/workspaces/${wsId}/items/${bronze.id}/lakehouse`);
    console.log(`║  Properties: ${JSON.stringify(props.data, null, 2).slice(0, 500)}`);
    console.log(`╚══════════════════════════════════════════════╝`);
  }
}

main().catch(e => console.error(e));
