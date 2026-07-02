import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const bronzeId = "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0";
const silverId = "f22c6173-1d38-4bca-bf45-a84e357f49e9";
const goldId = "a8049819-1163-431c-a72a-d26d517746b8";

async function checkTable(label, lakehouseId, tableName) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lakehouseId}/Tables/${tableName}?resource=filesystem&recursive=true`);
  const items = await new Promise((resolve) => {
    https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve(null);
      });
    });
  });

  if (!items) {
    console.log(`${label}: NOT FOUND`);
    return;
  }

  const parquetFiles = items.filter((f) => f.name.endsWith(".parquet"));
  const deltaLogFiles = items.filter((f) => f.name.includes("_delta_log") && f.name.endsWith(".json"));
  const totalSize = parquetFiles.reduce((s, f) => s + parseInt(f.contentLength || "0"), 0);

  // Read latest delta log to get record count
  let recordCount = 0;
  if (deltaLogFiles.length > 0) {
    const latestDeltaDir = `Tables/${tableName}/_delta_log`;
    const logFiles = deltaLogFiles.filter(f => f.name.startsWith(latestDeltaDir)).sort();
    if (logFiles.length > 0) {
      const lastLog = logFiles[logFiles.length - 1];
      const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lakehouseId}/${lastLog.name}`);
      const content = await new Promise((resolve) => {
        https.get(u2, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
          let d = "";
          res.on("data", (c) => (d += c));
          res.on("end", () => resolve(d));
        });
      });
      for (const line of content.trim().split("\n")) {
        try {
          const p = JSON.parse(line);
          if (p.add?.stats) recordCount += JSON.parse(p.add.stats).numRecords || 0;
        } catch {}
      }
    }
  }

  console.log(`${label}: ${parquetFiles.length} parquet, ${(totalSize / 1024 / 1024).toFixed(2)}MB, ~${recordCount} records`);
}

async function main() {
  console.log("=== Bronze ===");
  await checkTable("ClinicalFhir", bronzeId, "ClinicalFhir");

  console.log("\n=== Silver ===");
  for (const tbl of ["Patient", "PatientFromBronze", "SilverTest", "FhirTest", "Condition", "Encounter", "AllergyIntolerance", "DiagnosticReport", "Procedure", "Observation"]) {
    await checkTable(tbl, silverId, tbl);
  }

  console.log("\n=== Gold ===");
  for (const tbl of ["person", "condition_occurrence", "visit_occurrence", "observation", "procedure_occurrence", "drug_exposure", "measurement"]) {
    await checkTable(tbl, goldId, tbl);
  }
}

main();
