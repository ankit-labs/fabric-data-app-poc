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
  const nbContent = {
    cells: [
      {
        cell_type: "code",
        source: [
          "# Test write to Silver Lakehouse\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "\n",
          "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
          "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "\n",
          "# Test 1: Write simple test data to NEW silver table\n",
          "print(\"Test 1: Write test data to Silver/SilverTest...\")\n",
          "data = [(1, \"test1\"), (2, \"test2\")]\n",
          "schema = StructType([StructField(\"id\", IntegerType()), StructField(\"name\", StringType())])\n",
          "tdf = spark.createDataFrame(data, schema)\n",
          "try:\n",
          "    tdf.write.mode(\"overwrite\").format(\"delta\").save(f\"{sp}/Tables/SilverTest\")\n",
          "    print(\"  Write OK\")\n",
          "    v = spark.read.format(\"delta\").load(f\"{sp}/Tables/SilverTest\")\n",
          "    print(f\"  Verified: {v.count()} rows\")\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {str(e)[:200]}\")\n",
          "    import traceback; traceback.print_exc()\n",
          "\n",
          "# Test 2: Read from ClinicalFhir and write to NEW silver table\n",
          "print(\"\\nTest 2: Read ClinicalFhir and write to Silver/FhirTest...\")\n",
          "try:\n",
          "    cf = spark.read.format(\"delta\").load(f\"{bp}/Tables/ClinicalFhir\")\n",
          "    c = cf.count()\n",
          "    print(f\"  Read {c} records from ClinicalFhir\")\n",
          "    subset = cf.select(\"id\", \"resourceType\", \"lastUpdated\", \"fhirContent\").limit(100)\n",
          "    print(f\"  Selected {subset.count()} records to write\")\n",
          "    subset.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\", \"true\").save(f\"{sp}/Tables/FhirTest\")\n",
          "    print(\"  Write OK\")\n",
          "    v = spark.read.format(\"delta\").load(f\"{sp}/Tables/FhirTest\")\n",
          "    print(f\"  Verified: {v.count()} rows\")\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {str(e)[:200]}\")\n",
          "    import traceback; traceback.print_exc()\n",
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

  const payload = Buffer.from(JSON.stringify(nbContent), "utf-8").toString("base64");

  console.log("Creating silver write test...");
  await api("POST", "notebooks", {
    displayName: "etl_test_silver_write",
    definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] }
  });
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_test_silver_write");
  if (nb) {
    writeFileSync(join(ROOT, ".silver-write-test-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
