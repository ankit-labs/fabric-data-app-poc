import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const silverId = "f22c6173-1d38-4bca-bf45-a84e357f49e9";

async function readDeltaLog(lakehouseId, tableName) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lakehouseId}/Tables/${tableName}/_delta_log?resource=filesystem&recursive=true`);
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

  const jsonFiles = items.filter((f) => f.name.endsWith(".json")).sort((a, b) => a.name.localeCompare(b.name));
  console.log(`=== ${tableName}: ${jsonFiles.length} delta log files ===`);

  // Read the last file
  if (jsonFiles.length > 0) {
    const last = jsonFiles[jsonFiles.length - 1];
    const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${last.name}`);
    const content = await new Promise((resolve) => {
      https.get(u2, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => resolve(d));
      });
    });

    const lines = content.trim().split("\n");
    let recordCount = 0;
    let hasAdds = false;
    let commitInfo = null;
    for (const l of lines) {
      try {
        const p = JSON.parse(l);
        if (p.commitInfo) {
          commitInfo = p.commitInfo;
          const metrics = p.commitInfo.operationMetrics;
          if (metrics) {
            recordCount = parseInt(metrics.numOutputRows || metrics.numOutputBytes || "0");
          }
        }
        if (p.add) {
          hasAdds = true;
          if (p.add.stats) {
            const stats = JSON.parse(p.add.stats);
            recordCount += stats.numRecords || 0;
          }
        }
      } catch {}
    }
    console.log(`  Last file: ${last.name.split("/").pop()} (${(last.contentLength / 1024).toFixed(1)}KB)`);
    console.log(`  Has adds: ${hasAdds}, Commit metrics: ${JSON.stringify(commitInfo?.operationMetrics || {})}`);
    console.log(`  Records: ${recordCount}`);
    console.log(`  Operation: ${commitInfo?.operation || "unknown"}`);
    
    // Print first 3 lines
    console.log("\n  First 3 lines:");
    for (let i = 0; i < Math.min(3, lines.length); i++) {
      const line = lines[i].substring(0, 300);
      console.log(`  [${i}]: ${line}`);
    }
  }
}

async function main() {
  await readDeltaLog(silverId, "Patient");
  console.log();
  await readDeltaLog(silverId, "SilverTest");
  console.log();
  await readDeltaLog("3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "ClinicalFhir");
}

main();
