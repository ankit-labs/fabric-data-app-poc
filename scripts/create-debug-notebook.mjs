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
          "# DEBUG: Minimal ETL test\n",
          "print(\"=== Starting ETL Debug ===\")\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "\n",
          "# Test 1: Access Pharma Lakehouse (known working)\n",
          "print(\"\\nTest 1: Read Pharma brands...\")\n",
          "try:\n",
          "    p = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/128406b9-747a-4ee1-b9ca-b51c3e6e7d1b/Tables/brands\"\n",
          "    df = spark.read.format(\"delta\").load(p)\n",
          "    print(f\"  OK: {df.count()} rows\")\n",
          "    df.show(2)\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {e}\")\n",
          "\n",
          "# Test 2: Access Bronze delta table\n",
          "print(\"\\nTest 2: Read Bronze ClaimsCclfHeader...\")\n",
          "try:\n",
          "    p = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}/Tables/ClaimsCclfHeader\"\n",
          "    df = spark.read.format(\"delta\").load(p)\n",
          "    print(f\"  OK: {df.count()} rows\")\n",
          "    df.show(2)\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {e}\")\n",
          "\n",
          "# Test 3: Read NDJSON file from Bronze Files\n",
          "print(\"\\nTest 3: Read NDJSON from bronze Files...\")\n",
          "try:\n",
          "    src = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients/AllergyIntolerance-5.ndjson\"\n",
          "    df = spark.read.option(\"multiLine\", \"false\").json(src)\n",
          "    print(f\"  OK: {df.count()} records\")\n",
          "    print(f\"  Schema: {df.schema}\")\n",
          "    df.show(1, truncate=True, vertical=True)\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {e}\")\n",
          "    import traceback\n",
          "    traceback.print_exc()\n",
          "\n",
          "# Test 4: to_json operation\n",
          "print(\"\\nTest 4: to_json(struct(*))...\")\n",
          "try:\n",
          "    from pyspark.sql.functions import *\n",
          "    src = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients/AllergyIntolerance-5.ndjson\"\n",
          "    df = spark.read.option(\"multiLine\", \"false\").json(src)\n",
          "    result = df.select(\n",
          "        col(\"resourceType\"),\n",
          "        col(\"id\").alias(\"resource_id\"),\n",
          "        to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "        lit(\"test\").alias(\"sourceSystem\"),\n",
          "        lit(\"test.ndjson\").alias(\"filePath\"),\n",
          "        current_timestamp().alias(\"lastUpdated\")\n",
          "    )\n",
          "    print(f\"  OK: {result.count()} rows\")\n",
          "    result.show(1, truncate=True, vertical=True)\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {e}\")\n",
          "    import traceback\n",
          "    traceback.print_exc()\n",
          "\n",
          "print(\"\\n=== DEBUG COMPLETE ===\")\n",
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
    displayName: "etl_debug_test",
    definition: {
      format: "ipynb",
      parts: [{
        path: "notebook-content.ipynb",
        payload: payload,
        payloadType: "InlineBase64"
      }]
    }
  };

  console.log("Creating debug notebook...");
  const r = await api("POST", "notebooks", body);
  console.log(`Status: ${r.status}`);

  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const debugNB = (items.data?.value || []).find(n => n.displayName === "etl_debug_test");
  if (debugNB) {
    console.log(`Notebook ID: ${debugNB.id}`);
    writeFileSync(join(ROOT, ".debug-nb-id.txt"), debugNB.id);

    console.log("Triggering...");
    const t = await api("POST", `notebooks/${debugNB.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
