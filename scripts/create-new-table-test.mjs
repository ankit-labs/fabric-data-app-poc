#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const at = t.fabric;
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function api(method, path, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/${path}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" } };
    const r = https.request(opts, (res) => {
      let d = "";
      res.on("data", c => d += c);
      res.on("end", () => {
        try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null }); }
        catch { resolve({ ok: false, status: res.statusCode, raw: d.slice(0, 500) }); }
      });
    });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  const notebookContent = {
    cells: [
      {
        cell_type: "code",
        source: [
          "# Single cell: read NDJSON and write to NEW bronze table\n",
          "from pyspark.sql.functions import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "fp = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients/Patient-5.ndjson\"\n",
          "\n",
          "print(f\"Reading {fp}...\")\n",
          "df = spark.read.json(fp)\n",
          "c = df.count()\n",
          "print(f\"Read {c} records\")\n",
          "\n",
          "df_flat = df.select(\n",
          "    col(\"id\"),\n",
          "    col(\"resourceType\"),\n",
          "    to_json(struct(\"*\")).alias(\"raw\"),\n",
          "    current_timestamp().alias(\"createdAt\")\n",
          ")\n",
          "print(f\"Schema: {df_flat.schema}\")\n",
          "print(f\"Columns: {df_flat.columns}\")\n",
          "df_flat.show(2, truncate=False)\n",
          "\n",
          "# Write to new table PatientsRaw\n",
          "target = f\"{bronze_path}/Tables/PatientsRaw\"\n",
          "print(f\"Writing to {target}...\")\n",
          "df_flat.write.mode(\"overwrite\").format(\"delta\").save(target)\n",
          "print(\"Write OK\")\n",
          "\n",
          "# Verify\n",
          "v = spark.read.format(\"delta\").load(target)\n",
          "print(f\"Verified: {v.count()} rows\")\n",
        ],
        metadata: {}
      }
    ],
    metadata: {
      kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" },
      language_info: { name: "python", version: "3.10" }
    },
    nbformat: 4,
    nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(notebookContent), "utf-8").toString("base64");

  const body = {
    displayName: "etl_new_table",
    definition: {
      format: "ipynb",
      parts: [{
        path: "notebook-content.ipynb",
        payload: payload,
        payloadType: "InlineBase64"
      }]
    }
  };

  console.log("Creating...");
  const r = await api("POST", "notebooks", body);
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_new_table");
  if (nb) {
    writeFileSync(join(ROOT, ".new-table-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
