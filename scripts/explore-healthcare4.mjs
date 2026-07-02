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

function list(lhId) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lhId}?resource=filesystem&recursive=true`);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 15000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => {
        try {
          const j = JSON.parse(d);
          const paths = j.paths || [];
          const tables = [...new Set(paths.filter(p => /Tables\//.test(p.name) && p.isDirectory === "true").map(p => p.name.split("/").pop()).filter(Boolean))];
          const files = [...new Set(paths.filter(p => /^[^\/]+\/Files\//.test(p.name) && !p.isDirectory).map(p => p.name.replace(/^[^\/]+\/Files\//, "")))];
          const dataFiles = paths.filter(p => /^[^\/]+\/Tables\//.test(p.name) && !p.isDirectory).length;
          resolve({ tables, files, dataFiles });
        } catch(e) { resolve({ error: e.message, raw: d.slice(0, 500) }); }
      });
    });
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    req.on("error", e => resolve({ error: e.message }));
  });
}

async function main() {
  const lakes = [
    ["3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "bronze"],
    ["f22c6173-1d38-4bca-bf45-a84e357f49e9", "silver"],
    ["a8049819-1163-431c-a72a-d26d517746b8", "gold_omop"],
    ["cdcbbb94-8575-4448-85a5-6a8aca48b7f5", "admin"],
    ["128406b9-747a-4ee1-b9ca-b51c3e6e7d1b", "pharma"],
  ];
  for (const [id, name] of lakes) {
    console.log(`\n=== ${name} (${id}) ===`);
    const r = await list(id);
    if (r.error) { console.log("  ERR: " + r.error); continue; }
    console.log("  Tables dirs: " + (r.tables.length ? r.tables.join(", ") : "(none)"));
    console.log("  Files: " + (r.files.length ? r.files.slice(0, 20).join(", ") + (r.files.length > 20 ? "..." : "") : "(none)"));
    console.log("  Data files in Tables/: " + r.dataFiles);
  }
}

main().catch(e => console.error(e));
