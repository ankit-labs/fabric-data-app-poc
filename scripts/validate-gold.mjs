import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const gId = "a8049819-1163-431c-a72a-d26d517746b8";

async function getDeltaInfo(table) {
  const u = new URL("https://onelake.dfs.fabric.microsoft.com/" + wsId + "/" + gId + "/Tables/" + table + "/_delta_log?resource=filesystem&recursive=true");
  const items = await new Promise((resolve) => {
    https.get(u, { headers: { Authorization: "Bearer " + t.storage, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve([]);
      });
    });
  });
  const jsonFiles = items.filter(f => f.name.endsWith(".json")).sort();
  if (!jsonFiles.length) return { records: 0, bytes: 0 };
  
  const last = jsonFiles[jsonFiles.length - 1];
  const u2 = new URL("https://onelake.dfs.fabric.microsoft.com/" + wsId + "/" + last.name);
  const content = await new Promise((resolve) => {
    https.get(u2, { headers: { Authorization: "Bearer " + t.storage, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(d));
    });
  });
  
  let records = 0;
  let columns = [];
  for (const line of content.trim().split("\n")) {
    try {
      const p = JSON.parse(line);
      if (p.add?.stats) {
        const stats = JSON.parse(p.add.stats);
        records += stats.numRecords || 0;
        columns = stats.nullCount ? Object.keys(stats.nullCount) : [];
      }
      if (p.metaData?.schemaString) columns = JSON.parse(p.metaData.schemaString).fields.map(f => f.name);
    } catch {}
  }

  // Get size
  const u3 = new URL("https://onelake.dfs.fabric.microsoft.com/" + wsId + "/" + gId + "/Tables/" + table + "?resource=filesystem&recursive=true");
  const allItems = await new Promise((resolve) => {
    https.get(u3, { headers: { Authorization: "Bearer " + t.storage, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve([]);
      });
    });
  });
  const parquets = allItems.filter(f => f.name.endsWith(".parquet"));
  const bytes = parquets.reduce((s, f) => s + parseInt(f.contentLength || "0"), 0);

  return { records, bytes, columns };
}

async function main() {
  const tables = [
    "OMOP_Person",
    "OMOP_ConditionOccurrence",
    "OMOP_VisitOccurrence",
    "OMOP_ProcedureOccurrence",
    "OMOP_Measurement",
  ];

  console.log("=== OMOP Tables in Gold ===");
  for (const t2 of tables) {
    const info = await getDeltaInfo(t2);
    console.log(t2);
    console.log("  Rows: " + info.records);
    console.log("  Size: " + (info.bytes / 1024).toFixed(0) + " KB");
    console.log("  Cols: " + info.columns.slice(0, 12).join(", ") + (info.columns.length > 12 ? "..." : ""));
    console.log("");
  }
}
main();
