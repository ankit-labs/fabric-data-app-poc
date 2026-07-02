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
          "# Minimal test - find the failing operation\n",
          "from pyspark.sql.functions import *\n",
          "import traceback\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "\n",
          "# Test A: Read single NDJSON file\n",
          "print(\"=== Test A: Read single NDJSON ===\")\n",
          "try:\n",
          "    fp = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients/AllergyIntolerance-5.ndjson\"\n",
          "    df = spark.read.json(fp)\n",
          "    c = df.count()\n",
          "    print(f\"  OK: {c} records, schema: {df.schema}\")\n",
          "except Exception as e:\n",
          "    print(f\"  FAIL: {e}\")\n",
          "    traceback.print_exc()\n",
          "\n",
          "# Test B: Transform with to_json and matching schema\n",
          "print(\"\\n=== Test B: Transform ===\")\n",
          "try:\n",
          "    transformed = df.select(\n",
          "        col(\"id\"),\n",
          "        col(\"resourceType\"),\n",
          "        when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "        to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "        lit(\"test.ndjson\").alias(\"filePath\"),\n",
          "        lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "        current_timestamp().alias(\"createdDatetime\")\n",
          "    )\n",
          "    tc = transformed.count()\n",
          "    print(f\"  OK: {tc} rows, columns: {transformed.columns}\")\n",
          "    transformed.printSchema()\n",
          "    transformed.show(1, truncate=False, vertical=True)\n",
          "except Exception as e:\n",
          "    print(f\"  FAIL: {e}\")\n",
          "    traceback.print_exc()\n",
          "\n",
          "# Test C: Write to ClinicalFhir\n",
          "print(\"\\n=== Test C: Write to ClinicalFhir ===\")\n",
          "try:\n",
          "    target = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "    transformed.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target)\n",
          "    print(f\"  OK: Written to ClinicalFhir\")\n",
          "    v = spark.read.format(\"delta\").load(target)\n",
          "    print(f\"  Verified: {v.count()} rows\")\n",
          "except Exception as e:\n",
          "    print(f\"  FAIL: {e}\")\n",
          "    traceback.print_exc()\n",
          "\n",
          "print(\"\\n=== Done ===\")\n",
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
    displayName: "etl_minimal_test",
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
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_minimal_test");
  if (nb) {
    writeFileSync(join(ROOT, ".minimal-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
