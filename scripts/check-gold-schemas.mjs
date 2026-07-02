import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const goldId = "a8049819-1163-431c-a72a-d26d517746b8";

async function readSchema(tableName) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${goldId}/Tables/${tableName}/_delta_log?resource=filesystem&recursive=true`);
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

  const jsonFiles = items.filter((f) => f.name.endsWith(".json")).sort();
  if (jsonFiles.length === 0) {
    console.log(`${tableName}: no delta log`);
    return;
  }

  const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${jsonFiles[0].name}`);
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
      if (p.metaData) {
        const schema = JSON.parse(p.metaData.schemaString);
        console.log(`=== ${tableName} (${schema.fields.length} cols) ===`);
        for (const f of schema.fields) {
          console.log(`  ${f.name}: ${typeof f.type === 'object' ? JSON.stringify(f.type).slice(0, 80) : f.type}`);
        }
        return;
      }
    } catch {}
  }
}

async function main() {
  const tables = ["person", "condition_occurrence", "visit_occurrence", "procedure_occurrence", "observation", "drug_exposure", "measurement", "death", "provider", "care_site", "location"];
  for (const t of tables) {
    await readSchema(t);
  }
}

main();
