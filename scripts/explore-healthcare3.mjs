#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const st = t.storage;

function dfsGet(path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${path}`);
    const r = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2020-10-02" } }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d }));
    });
    r.on("error", e => resolve({ error: e.message }));
  });
}

async function explore(lhId, name) {
  console.log(`\n╔═══════════════════════════════════════╗`);
  console.log(`║  ${name}`);
  console.log(`║  ${lhId}`);
  console.log(`╠═══════════════════════════════════════╣`);

  // List Tables/
  console.log(`║  Listing Tables/...`);
  const tablesR = await dfsGet(`${lhId}?resource=filesystem&recursive=true`);
  if (tablesR.ok) {
    const j = JSON.parse(tablesR.data);
    const tableNames = [...new Set((j.paths || []).map(p => p.name.split("/")[0]).filter(Boolean))];
      if (tableNames.length > 0) {
      console.log(`║  Delta tables (${tableNames.length}):`);
      for (const name of tableNames) {
        console.log(`║    - ${name}`);
      }
    } else {
      console.log(`║  (no Delta tables)`);
    }
  } else {
    console.log(`║  Tables/: ${tablesR.status} ${JSON.stringify(tablesR.data || "")}`);
  }

  // List Files/
  console.log(`║  Listing Files/...`);
  const filesR = await dfsGet(`${lhId}?resource=filesystem&recursive=true`);
  if (filesR.ok) {
    const j = JSON.parse(filesR.data);
    const fileNames = (j.paths || []).map(p => p.name.split("/").pop()).filter(Boolean).filter((v,i,a) => a.indexOf(v) === i);
    if (fileNames.length > 0) {
      console.log(`║  Files (${fileNames.length}):`);
      for (const f of fileNames) console.log(`║    - ${f}`);
    } else {
      console.log(`║  (no files)`);
    }
  } else {
    console.log(`║  Files/: ${filesR.status}`);
  }

  console.log(`╚═══════════════════════════════════════╝`);
}

async function main() {
  const lakes = [
    ["3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "healthcare1_msft_bronze"],
    ["f22c6173-1d38-4bca-bf45-a84e357f49e9", "healthcare1_msft_silver"],
    ["a8049819-1163-431c-a72a-d26d517746b8", "healthcare1_msft_gold_omop"],
    ["cdcbbb94-8575-4448-85a5-6a8aca48b7f5", "healthcare1_msft_admin"],
  ];
  for (const [id, name] of lakes) {
    await explore(id, name);
  }

  // Also check our PharmaMarketAccess for the setup notebook results
  console.log(`\n╔═══════════════════════════════════════╗`);
  console.log(`║  PharmaMarketAccess (our setup)`);
  console.log(`║  128406b9-747a-4ee1-b9ca-b51c3e6e7d1b`);
  console.log(`╠═══════════════════════════════════════╣`);
  const tablesR = await dfsGet(`128406b9-747a-4ee1-b9ca-b51c3e6e7d1b?resource=filesystem&directory=Tables`);
  if (tablesR.ok) {
    const j = JSON.parse(tablesR.data);
    const tableNames = [...new Set((j.paths || []).map(p => p.name.split("/")[0]).filter(Boolean))];
    if (tableNames.length > 0) {
      console.log(`║  Delta tables: ${tableNames.join(", ")}`);
    } else {
      console.log(`║  No Delta tables yet — run the notebook!`);
    }
  } else {
    console.log(`║  ${tablesR.status}: ${(tablesR.data || "").slice(0, 100)}`);
  }
  console.log(`╚═══════════════════════════════════════╝\n`);
}

main().catch(e => console.error(e));
