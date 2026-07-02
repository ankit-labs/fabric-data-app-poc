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
    const r = https.request(opts, (res) => {
      let d = "";
      res.on("data", c => d += c);
      res.on("end", () => {
        const loc = res.headers["location"];
        try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null, location: loc }); }
        catch { resolve({ ok: false, status: res.statusCode, raw: d, location: loc }); }
      });
    });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  // Try triggering a notebook run
  const notebookId = "81d7c0b9-9479-4877-8cdb-01669da3ed74"; // fhir_ndjson_bronze_ingestion
  
  console.log("=== Step 1: Trigger Notebook: fhir_ndjson_bronze_ingestion ===");
  const run = await api("POST", `notebooks/${notebookId}/jobs/instances?jobType=RunNotebook`, {});
  console.log(`  Status: ${run.status}`);
  if (run.ok) console.log(`  OK: ${JSON.stringify(run.data).slice(0, 500)}`);
  else if (run.location) console.log(`  Location: ${run.location}`);
  else console.log(`  Response: ${JSON.stringify(run.raw || run.data || run.error).slice(0, 500)}`);

  // Try a different approach - list notebook definitions
  console.log("\n=== Step 2: Check notebook definition ===");
  const def = await api("GET", `notebooks/${notebookId}/definition`);
  console.log(`  Status: ${def.status}`);
  if (def.ok) console.log(`  OK: ${JSON.stringify(def.data).slice(0, 500)}`);
  else console.log(`  ${JSON.stringify(def.raw || def.data).slice(0, 500)}`);

  // Try to run the pipeline instead
  console.log("\n=== Step 3: Try triggering Pipeline: clinical_data_foundation_ingestion ===");
  const pipeId = "e9cb91a0-2984-4160-a9f7-87b8d23e5714";
  
  // Try pipeline job API
  const pipeRun = await api("POST", `items/${pipeId}/jobs/instances?jobType=Pipeline`, {});
  console.log(`  Status: ${pipeRun.status}`);
  if (pipeRun.ok) console.log(`  OK: ${JSON.stringify(pipeRun.data).slice(0, 500)}`);
  else if (pipeRun.location) console.log(`  Location: ${pipeRun.location}`);
  else console.log(`  ${JSON.stringify(pipeRun.raw || pipeRun.data || pipeRun.error).slice(0, 500)}`);

  // Try getting the pipeline definition
  console.log("\n=== Step 4: Get pipeline definition ===");
  const pipeDef = await api("GET", `dataPipelines/${pipeId}/definition`);
  console.log(`  Status: ${pipeDef.status}`);
  if (pipeDef.ok) console.log(`  OK: ${JSON.stringify(pipeDef.data).slice(0, 500)}`);
  else console.log(`  ${JSON.stringify(pipeDef.raw || pipeDef.data).slice(0, 500)}`);
}

main().catch(e => console.error(e));
