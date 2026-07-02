#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const st = t.storage;
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const adminLh = "cdcbbb94-8575-4448-85a5-6a8aca48b7f5";

function dfsRead(lhId, path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lhId}/${path}`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 15000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d, size: d.length }));
    });
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    req.on("error", e => resolve({ error: e.message }));
  });
}

async function main() {
  console.log("=== Admin Lakehouse Config Files ===\n");
  
  const configs = [
    "Files/system-configurations/deploymentParametersConfiguration.json",
    "Files/system-configurations/fileOrchestrationConfig.json",
    "Files/system-configurations/validationConfig.json",
  ];

  for (const cfg of configs) {
    console.log(`--- ${cfg} ---`);
    const r = await dfsRead(adminLh, cfg);
    if (r.ok) {
      try {
        const parsed = JSON.parse(r.data);
        console.log(JSON.stringify(parsed, null, 2).slice(0, 3000));
      } catch {
        console.log(r.data.slice(0, 2000));
      }
    } else {
      console.log(`  ${r.status}: ${r.error || "not found"}`);
    }
    console.log();
  }

  // Also look at the bronze data files to understand the input
  console.log("=== Bronze Sample Data Structure ===\n");
  const listing = await new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0?resource=filesystem&recursive=true`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 30000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => { try { resolve(JSON.parse(d).paths || []); } catch { resolve([]); } });
    });
    req.on("error", () => resolve([]));
  });

  // Show just the file paths under Files/ that are NOT delta-related
  const filePaths = listing
    .filter(p => !p.isDirectory)
    .filter(p => /^[^/]+\/Files\//.test(p.name))
    .map(p => p.name.replace(/^[^/]+\//, ""));

  console.log(`Total files: ${filePaths.length}`);
  
  // Show structure by first directory
  const dirs = new Set();
  for (const fp of filePaths) {
    const parts = fp.split("/");
    if (parts.length >= 3) dirs.add(parts[0] + "/" + parts[1] + "/" + parts[2]);
    else if (parts.length >= 2) dirs.add(parts[0] + "/" + parts[1]);
    else dirs.add(parts[0]);
  }
  
  console.log("\nDirectory structure:");
  for (const d of [...dirs].sort()) {
    const count = filePaths.filter(f => f.startsWith(d)).length;
    console.log(`  ${d}/ (${count} files)`);
  }
  
  // Also check the bronze delta tables - what do their 6 rows look like?
  // Read the actual parquet data? No, can't parse parquet easily.
  // But read the first row from a delta log to see what files are referenced
  console.log("\n=== Bronze Claims Delta Log (first file reference) ===");
  const claimsTables = [
    "ClaimsCclfHeader",
    "ClaimsCclfBeneficiaryDemographicsFile", 
    "ClaimsCclfLineItemDetails",
  ];
  
  for (const table of claimsTables) {
    const log = await dfsRead("3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", `Tables/${table}/_delta_log/00000000000000000000.json`);
    if (log.ok) {
      const lines = log.data.trim().split("\n").map(l => JSON.parse(l));
      const adds = lines.filter(l => l.add);
      console.log(`\n${table}: ${adds.length} parquet file(s)`);
      if (adds.length > 0) {
        try {
          const stats = JSON.parse(adds[0].add.stats || "{}");
          console.log(`  numRecords: ${stats.numRecords}`);
          console.log(`  minValues: ${JSON.stringify(stats.minValues || {})}`);
          console.log(`  maxValues: ${JSON.stringify(stats.maxValues || {})}`);
        } catch {}
      }
    }
  }

  // Check gold_omop - does it have the OMOP vocabulary loaded?
  console.log("\n=== Gold OMOP - concept table check ===");
  const conceptLog = await dfsRead("a8049819-1163-431c-a72a-d26d517746b8", "Tables/concept/_delta_log/00000000000000000000.json");
  if (conceptLog.ok) {
    const lines = conceptLog.data.trim().split("\n").map(l => JSON.parse(l));
    const commitInfo = lines.find(l => l.commitInfo);
    const add = lines.find(l => l.add);
    console.log(`  Has delta log: yes`);
    console.log(`  commitInfo: ${JSON.stringify(commitInfo?.commitInfo || {})}`);
    console.log(`  add: ${add ? JSON.stringify(add.add).slice(0, 300) : 'none'}`);
    if (add) {
      const stats = JSON.parse(add.add.stats || "{}");
      console.log(`  numRecords: ${stats.numRecords}`);
    }
  } else {
    console.log(`  No delta log found`);
  }
}

main().catch(e => console.error(e));
