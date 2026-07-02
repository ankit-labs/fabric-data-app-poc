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
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04", ...headers }, timeout: 120000 };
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
    const r = https.get(u, { headers: { Authorization: `Bearer ${st}`, "x-ms-version": "2024-08-04" }, timeout: 120000 }, (res) => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ ok: res.statusCode < 400, data: d, size: d.length }));
    });
    r.on("timeout", () => { r.destroy(); resolve({ error: "timeout" }); });
    r.on("error", e => resolve({ error: e.message }));
  });
}

async function copyFileToProcess(srcRelativePath, dstRelativePath) {
  console.log(`\nCopy: ${srcRelativePath} -> ${dstRelativePath}`);

  // Read source
  const src = await readFile(srcRelativePath);
  if (!src.ok || src.error) { console.log(`  Source read FAILED: ${src.error || src.status}`); return false; }
  console.log(`  Read ${(src.size / 1024).toFixed(1)}KB`);

  // Ensure parent directory exists by creating the file directly
  const targetPath = `Files/Process/${dstRelativePath}`;

  // Create empty file
  const create = await dfsReq("PUT", targetPath, "resource=file", { "Content-Length": "0" });
  if (!create.ok) { console.log(`  Create FAILED: ${create.status} ${create.data.slice(0, 200)}`); return false; }

  // Append data in chunks if > 50MB
  const maxChunk = 50 * 1024 * 1024;
  if (src.size > maxChunk) {
    console.log(`  File too large for single append (${src.size} bytes), need chunked upload`);
    // For now, skip large files
    console.log(`  SKIPPING large file`);
    return false;
  }

  const append = await dfsReq("PATCH", targetPath, `action=append&position=0`, { "Content-Type": "application/octet-stream", "Content-Length": String(src.size) }, src.data);
  if (!append.ok) { console.log(`  Append FAILED: ${append.status} ${append.data.slice(0, 300)}`); return false; }

  const flush = await dfsReq("PATCH", targetPath, `action=flush&position=${src.size}`, { "Content-Type": "application/octet-stream" });
  if (!flush.ok) { console.log(`  Flush FAILED: ${flush.status} ${flush.data.slice(0, 200)}`); return false; }

  console.log(`  Copied OK (${(src.size / 1024).toFixed(1)}KB)`);
  return true;
}

async function main() {
  // First, ensure the Process/Clinical/FHIR-NDJSON directory exists
  console.log("Creating directory structure...");
  const dirs = [
    "Files/Process/Clinical/FHIR-NDJSON",
    "Files/Process/Claims/CCLF",
  ];
  for (const dir of dirs) {
    const r = await dfsReq("PUT", dir, "resource=directory", { "Content-Length": "0" });
    console.log(`  mkdir ${dir}: ${r.status}`);
    if (!r.ok && r.status !== 409) { console.log(`    ${r.data.slice(0, 200)}`); }
  }

  // Copy a small NDJSON file first (just the head of the data)
  const srcBase = "Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients";
  
  // Start with tiny test file
  await copyFileToProcess(
    `${srcBase}/AllergyIntolerance-5.ndjson`,
    "Clinical/FHIR-NDJSON/AllergyIntolerance.ndjson"
  );

  // Also copy the small AllergyIntolerance-5.ndjson directly (it's 0.9KB, 1 record)
  // Actually, let's label it clearly as a test file
  await copyFileToProcess(
    `${srcBase}/AllergyIntolerance-5.ndjson`,
    "Clinical/FHIR-NDJSON/test_AllergyIntolerance.ndjson"
  );
}

main().catch(e => console.error(e));
