import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function getLatestDelta(name, path) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${path}/_delta_log?resource=filesystem&recursive=true`);
  const items = await new Promise((resolve, reject) => {
    https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve([]);
      });
    });
  });

  const jsonFiles = items.filter((f) => f.name.endsWith(".json"));
  console.log(`${name} delta log: ${jsonFiles.length} JSON files`);

  if (jsonFiles.length > 0) {
    const latest = jsonFiles[jsonFiles.length - 1];
    const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${latest.name}`);
    const content = await new Promise((resolve) => {
      https.get(u2, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => resolve(d));
      });
    });

    const lines = content.trim().split("\n");
    let numRecords = 0;
    for (const l of lines) {
      try {
        const p = JSON.parse(l);
        if (p.add?.stats) numRecords += JSON.parse(p.add.stats).numRecords || 0;
      } catch {}
    }
    console.log(`Latest version records: ${numRecords}`);
    return numRecords;
  }
  return 0;
}

async function checkParquetFiles(name, path) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${path}?resource=filesystem&recursive=true`);
  const items = await new Promise((resolve) => {
    https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve([]);
      });
    });
  });

  const parquetFiles = items.filter((f) => f.name.endsWith(".parquet"));
  const totalSize = parquetFiles.reduce((s, f) => s + parseInt(f.contentLength || "0"), 0);
  console.log(`${name} parquet files: ${parquetFiles.length}, total: ${(totalSize / 1024 / 1024).toFixed(2)}MB`);
  if (parquetFiles.length > 0) {
    // Show unique resource type partitions
    const partitions = new Set();
    parquetFiles.forEach((f) => {
      const parts = f.name.split("/");
      // resourceType=XXX/
      for (const p of parts) {
        if (p.startsWith("resourceType=")) partitions.add(p.replace("resourceType=", ""));
      }
    });
    if (partitions.size > 0) console.log(`Partitions: ${[...partitions].join(", ")}`);
  }
}

async function main() {
  await getLatestDelta("ClinicalFhir", "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/ClinicalFhir");
  await checkParquetFiles("ClinicalFhir", "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/ClinicalFhir");
}

main();
