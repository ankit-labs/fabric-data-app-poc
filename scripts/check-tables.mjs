import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function checkDeltaLog(name, path) {
  return new Promise((resolve) => {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${path}/_delta_log?resource=filesystem&recursive=true`);
    https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode < 400) {
          const items = JSON.parse(d).paths || [];
          const jsonFiles = items.filter((f) => f.name.endsWith(".json"));
          console.log(`=== ${name} _delta_log ===`);
          console.log(`JSON files: ${jsonFiles.length}`);
          jsonFiles.forEach((f) =>
            console.log(`  ${f.name.split("/").pop()} (${Math.round(f.contentLength / 1024)}KB)`)
          );
          if (jsonFiles.length > 0) {
            const latest = jsonFiles[jsonFiles.length - 1];
            const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${latest.name}`);
            https.get(u2, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res2) => {
              let d2 = "";
              res2.on("data", (c) => (d2 += c));
              res2.on("end", () => {
                const lines = d2.trim().split("\n");
                const adds = lines.filter((l) => l.includes('"add"'));
                const removes = lines.filter((l) => l.includes('"remove"'));
                let numRecords = 0;
                for (const l of lines) {
                  try {
                    const p = JSON.parse(l);
                    if (p.add?.stats) numRecords += JSON.parse(p.add.stats).numRecords || 0;
                  } catch {}
                }
                console.log(`Adds: ${adds.length}, Removes: ${removes.length}`);
                console.log(`Records in version: ${numRecords}`);
                resolve();
              });
            });
          } else {
            resolve();
          }
        } else {
          console.log(`${name} _delta_log: ${res.statusCode}`);
          resolve();
        }
      });
    });
  });
}

async function main() {
  await checkDeltaLog("ClinicalFhir", "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/ClinicalFhir");
  await checkDeltaLog("PatientsRaw", "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/PatientsRaw");
  await checkDeltaLog("DiagTest", "3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/DiagTest");

  // Also check parquet files
  console.log("\n=== Parquet file sizes ===");
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0/Tables/ClinicalFhir?resource=filesystem&recursive=true`);
  https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
    let d = "";
    res.on("data", (c) => (d += c));
    res.on("end", () => {
      if (res.statusCode < 400) {
        const items = JSON.parse(d).paths || [];
        const parquetFiles = items.filter((f) => f.name.endsWith(".parquet"));
        console.log(`ClinicalFhir parquet files: ${parquetFiles.length}`);
        const totalSize = parquetFiles.reduce((s, f) => s + parseInt(f.contentLength || "0"), 0);
        console.log(`Total data size: ${(totalSize / 1024 / 1024).toFixed(2)}MB`);
        parquetFiles.slice(0, 5).forEach((f) =>
          console.log(`  ${f.name.split("/").pop()} (${Math.round(f.contentLength / 1024)}KB)`)
        );
      }
    });
  });
}

main();
