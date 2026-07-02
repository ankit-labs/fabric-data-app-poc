#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const st = t.storage;
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function dfsRead(lhId, path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lhId}/${path}`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 10000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d }));
    });
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    req.on("error", e => resolve({ error: e.message }));
  });
}

async function checkDeltaTable(lhId, tableName) {
  console.log(`\n--- ${tableName} ---`);
  // Read latest delta log
  for (let i = 0; i <= 10; i++) {
    const logFile = `Tables/${tableName}/_delta_log/0000000000000000000${i}.json`;
    const r = await dfsRead(lhId, logFile);
    if (r.ok) {
      const lines = r.data.trim().split("\n");
      const first = JSON.parse(lines[lines.length - 1]); // last action = commit info
      const addActions = lines.map(l => JSON.parse(l)).filter(a => a.add);
      const totalRows = addActions.reduce((s, a) => s + (a.add.stats ? JSON.parse(a.add.stats).numRecords || 0 : 0), 0);
      
      // Get schema from first add action or protocol
      const meta = lines.map(l => JSON.parse(l)).find(a => a.metaData);
      let schema = "";
      if (meta && meta.metaData && meta.metaData.schemaString) {
        const fields = JSON.parse(meta.metaData.schemaString).fields || [];
        schema = fields.map(f => `${f.name}:${f.type}`).join(", ");
      }
      console.log(`  Log ${logFile}: ${totalRows} rows, schema: ${schema.slice(0, 200)}`);
      return true;
    }
  }
  console.log(`  No delta logs found`);
  return false;
}

async function main() {
  // Check pharma tables
  console.log("=== PharmaMarketAccess ===");
  await checkDeltaTable("128406b9-747a-4ee1-b9ca-b51c3e6e7d1b", "brands");
  await checkDeltaTable("128406b9-747a-4ee1-b9ca-b51c3e6e7d1b", "quarterly_metrics");
  await checkDeltaTable("128406b9-747a-4ee1-b9ca-b51c3e6e7d1b", "therapy_areas");
  
  // Check a few gold_omop tables
  console.log("\n=== gold_omop (sample tables) ===");
  await checkDeltaTable("a8049819-1163-431c-a72a-d26d517746b8", "person");
  await checkDeltaTable("a8049819-1163-431c-a72a-d26d517746b8", "condition_occurrence");
  await checkDeltaTable("a8049819-1163-431c-a72a-d26d517746b8", "drug_exposure");
  await checkDeltaTable("a8049819-1163-431c-a72a-d26d517746b8", "measurement");
  await checkDeltaTable("a8049819-1163-431c-a72a-d26d517746b8", "concept");
}

main().catch(e => console.error(e));
