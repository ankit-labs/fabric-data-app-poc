#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const st = t.storage;
const at = t.fabric;
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function dfsGet(lhId, path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lhId}/${path}`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 10000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d, size: d.length }));
    });
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    req.on("error", e => resolve({ error: e.message }));
  });
}

async function exploreDeltaTable(lhId, tableName) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const dir = attempt === 0 ? "_delta_log" : "_commits";
    for (let i = 0; i <= 10; i++) {
      const logFile = `Tables/${tableName}/${dir}/0000000000000000000${i}.json`;
      const r = await dfsGet(lhId, logFile);
      if (r.ok && r.size > 0) {
        try {
          const lines = r.data.trim().split("\n");
          const addActions = lines.map(l => JSON.parse(l)).filter(a => a.add);
          const totalRows = addActions.reduce((s, a) => s + (a.add.stats ? JSON.parse(a.add.stats).numRecords || 0 : 0), 0);
          const meta = lines.map(l => JSON.parse(l)).find(a => a.metaData);
          let schema = "";
          if (meta && meta.metaData && meta.metaData.schemaString) {
            const fields = JSON.parse(meta.metaData.schemaString).fields || [];
            schema = fields.map(f => `${f.name}:${f.type}`).join(", ");
          }
          return { rows: totalRows, schema };
        } catch (e) {
          return { rows: -2, schema: `parse_error: ${e.message}` };
        }
      }
    }
  }
  return { rows: -1, schema: "" };
}

function fabricApi(method, path, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/${path}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" } };
    const r = https.request(opts, (res) => { let d = ""; res.on("data", c => d += c); res.on("end", () => { try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: JSON.parse(d) }); } catch { resolve({ ok: false, status: res.statusCode, raw: d }); } }); });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  const lakes = [
    ["3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "bronze", "Raw claims + FHIR"],
    ["f22c6173-1d38-4bca-bf45-a84e357f49e9", "silver", "FHIR → OMOP cleansed"],
    ["a8049819-1163-431c-a72a-d26d517746b8", "gold_omop", "OMOP CDM"],
    ["cdcbbb94-8575-4448-85a5-6a8aca48b7f5", "admin", "Config/Orchestration"],
  ];

  for (const [id, name, desc] of lakes) {
    console.log(`\n${"=".repeat(72)}`);
    console.log(`  ${name} — ${desc} (${id})`);
    console.log(`  ${"=".repeat(72)}`);

    // List all paths recursively
    console.log(`\n  Scanning...`);
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${id}?resource=filesystem&recursive=true`);
    const result = await new Promise((resolve) => {
      const r = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 20000 }, (res) => {
        let d = ""; res.on("data", c => d += c); res.on("end", () => { try { resolve(JSON.parse(d).paths || []); } catch { resolve([]); } });
      });
      r.on("error", () => resolve([]));
    });

    // Get table directories that have _delta_log or _commits
    const tableDirs = [...new Set(result.filter(p => /Tables\/([^/]+)\/(_delta_log|_commits)/.test(p.name)).map(p => p.name.match(/Tables\/([^/]+)\/(_delta_log|_commits)/)[1]).filter(n => n !== '_delta_log' && n !== '_commits'))].sort();
    
    // Get file listing
    const files = [...new Set(result.filter(p => /^[^/]+\/Files\/(.+)$/.test(p.name) && !p.isDirectory).map(p => p.name.match(/^[^/]+\/Files\/(.+)$/)[1]))].sort();

    console.log(`  Tables: ${tableDirs.length} ${tableDirs.length > 20 ? "(showing first 20)" : ""}`);
    const tablesToShow = tableDirs.slice(0, 20);
    
    // Check row counts for tables
    const tableResults = [];
    for (const table of tablesToShow) {
      const info = await exploreDeltaTable(id, table);
      if (info.rows >= 0) {
        const fields = info.schema.split(", ").slice(0, 6);
        tableResults.push({ name: table, rows: info.rows, fields, schema: info.schema });
      }
    }
    
    // Sort by row count descending
    tableResults.sort((a, b) => b.rows - a.rows);
    
    for (const tr of tableResults) {
      const f = tr.fields.filter(Boolean).join(", ") + (tr.fields.length < (tr.schema || "").split(", ").filter(Boolean).length ? "..." : "");
      console.log(`    ${tr.rows.toString().padStart(6)} rows  ${tr.name.padEnd(30)}  ${f}`);
      if (tr.rows > 0) {
        // Try to read first parquet file to get sample values
        const parqFiles = result.filter(p => p.name.startsWith(id + "/Tables/" + tr.name) && /\.snappy\.parquet$/.test(p.name) && !p.isDirectory);
        if (parqFiles.length > 0) {
          const pf = parqFiles[0];
          // Can't easily parse parquet in Node, but note the size
          const size = parseInt(pf.contentLength || "0");
          const mb = (size / 1024 / 1024).toFixed(2);
          console.log(`           (${parqFiles.length} parquet files, ${mb}MB)`);
        }
      }
    }

    if (tableDirs.length > 20) {
      console.log(`    ... and ${tableDirs.length - 20} more tables`);
    }

    if (files.length > 0) {
      console.log(`\n  Files (${files.length}):`);
      for (const f of files.slice(0, 10)) console.log(`    ${f}`);
      if (files.length > 10) console.log(`    ... and ${files.length - 10} more`);
    }
  }

  // Check the Gold OMOP semantic model
  console.log(`\n${"=".repeat(72)}`);
  console.log(`  Semantic Model: healthcare1_OMOP_MSFT (5cf02357-4bf9-4e5f-9a83-a4aa0ef6a8a6)`);
  console.log(`  ${"=".repeat(72)}`);
  
  // Try to get TMDL definition
  const sm = await fabricApi("GET", "semanticModels/5cf02357-4bf9-4e5f-9a83-a4aa0ef6a8a6");
  if (sm.ok) {
    console.log(`  Type: ${sm.data.type}`);
    console.log(`  Display name: ${sm.data.displayName}`);
    console.log(`  Properties: ${JSON.stringify(sm.data.properties || {}, null, 2)}`);
  } else {
    console.log(`  Get model: ${sm.status} ${JSON.stringify(sm.raw || sm.data)}`);
  }

  // Try to list tables in the semantic model
  const tables = await fabricApi("GET", "semanticModels/5cf02357-4bf9-4e5f-9a83-a4aa0ef6a8a6/tables");
  if (tables.ok) {
    console.log(`  Tables in semantic model:`);
    for (const t of tables.data.value || []) {
      console.log(`    ${t.name}`);
    }
  } else {
    console.log(`  List tables: ${tables.status} ${JSON.stringify(tables.raw || tables.data)}`);
  }

  // Try to get measures
  const measures = await fabricApi("GET", "semanticModels/5cf02357-4bf9-4e5f-9a83-a4aa0ef6a8a6/measures");
  if (measures.ok) {
    console.log(`  Measures: ${measures.data.value ? measures.data.value.length : 0}`);
    for (const m of (measures.data.value || []).slice(0, 20)) {
      console.log(`    ${m.name} (${m.table})`);
    }
  } else {
    console.log(`  List measures: ${measures.status}`);
  }
}

main().catch(e => console.error(e));
