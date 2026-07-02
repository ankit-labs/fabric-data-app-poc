import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const silverId = "f22c6173-1d38-4bca-bf45-a84e357f49e9";

async function readFullSchema(lakehouseId, tableName) {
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

  const jsonFiles = items.filter((f) => f.name.endsWith(".json")).sort();
  if (jsonFiles.length === 0) {
    console.log(`${tableName}: no delta log`);
    return;
  }

  // Read version 0 to get the schema
  const v0 = jsonFiles[0];
  const u2 = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${v0.name}`);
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
        console.log(`=== ${tableName} Schema ===`);
        console.log(`Columns (${schema.fields.length}):`);
        for (const f of schema.fields) {
          console.log(`  ${f.name}: ${f.type}${f.nullable ? "" : " (NOT NULL)"}`);
        }
        return;
      }
    } catch {}
  }
  console.log(`${tableName}: no schema found in delta log`);
}

async function main() {
  await readFullSchema(silverId, "Patient");
  console.log();
  await readFullSchema(silverId, "Condition");
  console.log();
  await readFullSchema(silverId, "Encounter");
  console.log();
  await readFullSchema(silverId, "Observation");
  console.log();
  await readFullSchema(silverId, "Procedure");
  console.log();
  await readFullSchema(silverId, "AllergyIntolerance");
  console.log();
  await readFullSchema(silverId, "DiagnosticReport");
}

main();
