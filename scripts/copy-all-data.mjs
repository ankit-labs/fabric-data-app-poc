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
const bronzeId = "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0";

function dfsReq(method, path, qs, headers, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${bronzeId}/${path}${qs ? "?" + qs : ""}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04", ...headers }, timeout: 600000 };
    const r = https.request(opts, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d }));
    });
    r.on("timeout", () => { r.destroy(); resolve({ error: "timeout" }); });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function readFile(path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${bronzeId}/${path}`);
    const r = https.get(u, { headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 300000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, data: d, size: d.length }));
    });
    r.on("timeout", () => { r.destroy(); resolve({ error: "timeout" }); });
    r.on("error", e => resolve({ error: e.message }));
  });
}

async function copyFile(srcRelativePath, dstRelativePath) {
  console.log(`\n${srcRelativePath}`);
  process.stdout.write(`  -> ${dstRelativePath} ... `);

  const src = await readFile(srcRelativePath);
  if (!src.ok || src.error) { console.log(`FAILED (source: ${src.error || src.status})`); return false; }
  
  const targetPath = `Files/Process/${dstRelativePath}`;
  const sizeMB = (src.size / 1024 / 1024).toFixed(1);

  const create = await dfsReq("PUT", targetPath, "resource=file", { "Content-Length": "0" });
  if (!create.ok) { console.log(`FAILED (create: ${create.status})`); return false; }

  const append = await dfsReq("PATCH", targetPath, "action=append&position=0", { "Content-Type": "application/octet-stream", "Content-Length": String(src.size) }, src.data);
  if (!append.ok) { console.log(`FAILED (append: ${append.status} ${append.data.slice(0,100)})`); return false; }

  const flush = await dfsReq("PATCH", targetPath, `action=flush&position=${src.size}`, { "Content-Type": "application/octet-stream" });
  if (!flush.ok) { console.log(`FAILED (flush: ${flush.status})`); return false; }

  console.log(`OK (${sizeMB}MB)`);
  return true;
}

async function getListing() {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${bronzeId}?resource=filesystem&recursive=true`);
    https.get(u, { headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 30000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => { try { resolve(JSON.parse(d).paths || []); } catch { resolve([]); } });
    }).on("error", () => resolve([]));
  });
}

async function main() {
  // Get all files in SampleData
  const listing = await getListing();
  const ndjsonFiles = listing
    .filter(p => /SampleData\/Clinical\/FHIR-NDJSON/.test(p.name) && /\.ndjson$/.test(p.name) && !p.isDirectory)
    .map(p => ({ full: p.name, name: p.name.split("/").pop(), size: parseInt(p.contentLength || "0") }))
    .sort((a, b) => a.size - b.size);

  console.log("=== FHIR NDJSON Files (sorted by size) ===\n");
  for (const f of ndjsonFiles) {
    const mb = (f.size / 1024 / 1024).toFixed(1);
    const src = f.full.replace(/^[^/]+\//, ""); // Remove lakehouse ID prefix
    console.log(`  ${mb.padStart(8)}MB  ${f.name}  (${src})`);
  }

  // Create target directories
  console.log("\n=== Creating directories under Process/ ===");
  const dirs = [
    "Files/Process/Clinical/FHIR-NDJSON/Fabric-HDS",
    "Files/Process/Clinical/FHIR-NDJSON/AHDS",
  ];
  for (const dir of dirs) {
    const r = await dfsReq("PUT", dir, "resource=directory", { "Content-Length": "0" });
    console.log(`  ${dir}: ${r.status}`);
  }

  // Copy small files first (< 100MB)
  console.log("\n=== Copying small files (< 100MB) ===");
  const smallFiles = ndjsonFiles.filter(f => f.size < 100 * 1024 * 1024);
  const srcBase = "Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients";
  
  for (const f of smallFiles.slice(0, 10)) {
    const src = srcBase + "/" + f.name;
    await copyFile(src, "Clinical/FHIR-NDJSON/" + f.name);
  }

  // Copy a few medium files (100MB - 500MB)
  console.log("\n=== Copying medium files (100-500MB) ===");
  const medFiles = ndjsonFiles.filter(f => f.size >= 100 * 1024 * 1024 && f.size < 500 * 1024 * 1024);
  for (const f of medFiles.slice(0, 3)) {
    const src = srcBase + "/" + f.name;
    await copyFile(src, "Clinical/FHIR-NDJSON/" + f.name);
  }

  // Verify what we have in Process
  console.log("\n=== Verification ===");
  const pListing = await getListing();
  const processNDJSON = pListing
    .filter(p => /Process\/Clinical\/FHIR-NDJSON/.test(p.name) && !p.isDirectory)
    .map(p => ({ name: p.name.split("/").pop(), size: (parseInt(p.contentLength || "0") / 1024 / 1024).toFixed(1) }));
  
  console.log(`Files in Process/Clinical/FHIR-NDJSON/: ${processNDJSON.length}`);
  for (const f of processNDJSON) {
    console.log(`  ${f.size.padStart(8)}MB  ${f.name}`);
  }
}

main().catch(e => console.error(e));
