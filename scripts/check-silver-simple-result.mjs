import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const silverId = "f22c6173-1d38-4bca-bf45-a84e357f49e9";

async function checkTable(tableName) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${silverId}/Tables/${tableName}?resource=filesystem&recursive=true`);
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

  if (!items) return console.log(`${tableName}: NOT FOUND`);

  const parquetFiles = items.filter((f) => f.name.endsWith(".parquet"));
  const totalSize = parquetFiles.reduce((s, f) => s + parseInt(f.contentLength || "0"), 0);
  const deltaLogFiles = items.filter((f) => f.name.includes("_delta_log") && f.name.endsWith(".json"));

  // Read latest delta log for record count
  let records = 0;
  if (deltaLogFiles.length > 0) {
    const lastLog = deltaLogFiles[deltaLogFiles.length - 1];
    const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lastLog.name}`);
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
        if (p.commitInfo?.operationMetrics?.numOutputRows) {
          records = parseInt(p.commitInfo.operationMetrics.numOutputRows);
        }
      } catch {}
    }
  }

  console.log(`${tableName}: ${parquetFiles.length} parquet, ${(totalSize / 1024).toFixed(0)}KB, ${records} records`);
}

async function main() {
  console.log("=== Silver Tables ===");
  const tables = ["Patient", "Condition", "Encounter", "AllergyIntolerance", "Procedure", "Observation", "DiagnosticReport", "PatientTest"];
  for (const tbl of tables) {
    await checkTable(tbl);
  }
}

main();
