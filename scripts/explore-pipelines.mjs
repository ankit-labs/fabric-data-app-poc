#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const at = t.fabric;
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function api(method, path, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/${path}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" } };
    const r = https.request(opts, (res) => { let d = ""; res.on("data", c => d += c); res.on("end", () => { try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: JSON.parse(d) }); } catch { resolve({ ok: false, status: res.statusCode, raw: d }); } }); });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function explorer(method, path) {
  const r = await api(method, path);
  if (r.error) console.log(`  ERR: ${r.error}`);
  else if (r.ok) return r.data;
  else console.log(`  ${r.status}: ${JSON.stringify(r.raw || r.data).slice(0, 300)}`);
  return null;
}

async function main() {
  // List all items in workspace
  console.log("=== Workspace Items ===");
  const items = await explorer("GET", "items");
  if (items?.value) {
    for (const item of items.value.sort((a, b) => a.type.localeCompare(b.type))) {
      console.log(`  [${item.type.padEnd(18)}] ${item.displayName.padEnd(40)} ${item.id}`);
    }
  }

  // List pipelines specifically
  console.log("\n=== Pipelines ===");
  const pipelines = await explorer("GET", "pipelines");
  if (pipelines?.value) {
    for (const p of pipelines.value) {
      console.log(`  ${p.displayName.padEnd(40)} ${p.id}`);
    }
  } else {
    console.log("  (no pipeline API or none found)");
  }

  // Check if there's a pipeline item
  console.log("\n=== Pipeline Items (by type) ===");
  if (items?.value) {
    const pipelineItems = items.value.filter(i => i.type === "Pipeline" || i.type === "DataPipeline");
    for (const p of pipelineItems) {
      console.log(`  ${p.displayName} (${p.id})`);
      
      // Try to get pipeline details
      const detail = await explorer("GET", `items/${p.id}/pipeline`);
      if (detail) console.log(`    Details: ${JSON.stringify(detail).slice(0, 500)}`);
      
      // Try to list jobs
      const jobs = await explorer("GET", `items/${p.id}/jobs`);
      if (jobs) console.log(`    Jobs: ${JSON.stringify(jobs).slice(0, 300)}`);
    }
  }

  // List notebooks
  console.log("\n=== Notebooks ===");
  if (items?.value) {
    const notebooks = items.value.filter(i => i.type === "Notebook" || i.type === "SparkNotebook");
    for (const n of notebooks) {
      console.log(`  ${n.displayName.padEnd(40)} ${n.id}`);
    }
  }

  // Try to get semantic model details for the OMOP model
  console.log("\n=== OMOP Semantic Model Tables ===");
  const smTables = await explorer("GET", "semanticModels/5cf02357-4bf9-4e5f-9a83-a4aa0ef6a8a6/tables");
  if (smTables?.value) {
    for (const t of smTables.value) console.log(`  ${t.name}`);
  }
}

main().catch(e => console.error(e));
