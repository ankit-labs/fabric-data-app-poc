#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const tok = t.storage || t.fabric;

function dfsGet(path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${path}`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${tok}`, "x-ms-version": "2020-10-02" } }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d }));
    });
    req.on("error", e => resolve({ error: e.message }));
    req.end();
  });
}

function listItems(type) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items${type ? `?type=${type}` : ""}`);
    https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${t.fabric}` } }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve(JSON.parse(d)));
    }).on("error", e => resolve({ error: e.message }));
  });
}

async function exploreLakehouse(lhId, name) {
  console.log(`\n╔════════════════════════════════════╗`);
  console.log(`║  ${name.padEnd(34)}║`);
  console.log(`╠════════════════════════════════════╣`);

  // List Tables/
  const tables = await dfsGet(`${lhId}/Tables?resource=filesystem&directory=Tables`);
  if (tables.ok) {
    const j = JSON.parse(tables.data);
    const tableNames = [...new Set((j.paths || []).map(p => p.name.split("/")[0]).filter(Boolean))];
    console.log(`║  Tables: ${tableNames.length > 0 ? tableNames.join(", ") : "(none)"}`);
    if (tableNames.length > 0) console.log(`║  Count:   ${tableNames.length}`);

    // Check one table's schema
    if (tableNames.length > 0) {
      const tName = tableNames[0];
      const schema = await dfsGet(`${lhId}/Tables/${tName}/_delta_log/00000000000000000001.json`);
      if (schema.ok) {
        try {
          const log = JSON.parse(schema.data);
          const meta = log.metaData || log;
          const schemaStr = meta.schemaString || (meta.schema && JSON.stringify(meta.schema));
          console.log(`║  Sample table: ${tName}`);
          if (schemaStr) console.log(`║  Schema: ${schemaStr.slice(0, 200)}`);
        } catch {}
      }
    }
  } else {
    console.log(`║  Status: ${tables.status} ${(tables.data || "").slice(0, 100)}`);
  }

  // List Files/
  const files = await dfsGet(`${lhId}/Files?resource=filesystem&directory=Files`);
  if (files.ok) {
    const j = JSON.parse(files.data);
    const fileNames = (j.paths || []).map(p => p.name.split("/").pop()).filter(Boolean);
    if (fileNames.length > 0) console.log(`║  Files:   ${fileNames.join(", ")}`);
  }

  console.log(`╚════════════════════════════════════╝`);
}

async function exploreSemanticModel(smId, name) {
  console.log(`\n╔════════════════════════════════════╗`);
  console.log(`║  📐 ${name.padEnd(32)}║`);
  console.log(`╠════════════════════════════════════╣`);

  // Get item details
  const r = await new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items/${smId}`);
    https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${t.fabric}` } }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve(JSON.parse(d)));
    }).on("error", e => resolve({ error: e.message }));
  });
  console.log(`║  Properties: ${JSON.stringify(r).slice(0, 200)}`);
  console.log(`╚════════════════════════════════════╝`);

  // Try to get tables via TOM endpoint
}

async function main() {
  console.log("Exploring healthcare1 OMOP solution...\n");

  // 1. List all healthcare lakehouses
  const items = await listItems();
  const lhItems = (items.value || []).filter(i => i.type === "Lakehouse" && i.displayName.startsWith("healthcare1"));
  const smItems = (items.value || []).filter(i => i.type === "SemanticModel" && i.displayName.startsWith("healthcare1"));

  console.log(`Found ${lhItems.length} healthcare Lakehouses, ${smItems.length} SemanticModels\n`);

  // 2. Explore each Lakehouse
  for (const lh of lhItems) {
    await exploreLakehouse(lh.id, lh.displayName);
  }

  // 3. Explore semantic model
  for (const sm of smItems) {
    await exploreSemanticModel(sm.id, sm.displayName);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
