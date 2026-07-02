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
          "# Healthcare MSFT ETL - Ingest NDJSON into bronze ClinicalFhir\n",
          "from pyspark.sql.functions import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "source_base = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "target_table = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "\n",
          "print(f\"Source: {source_base}\")\n",
          "print(f\"Target: {target_table}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Read just one small NDJSON file and write it\n",
          "fname = \"AllergyIntolerance-5.ndjson\"\n",
          "file_path = f\"{source_base}/{fname}\"\n",
          "print(f\"Reading {fname}...\")\n",
          "\n",
          "df = spark.read.option(\"multiLine\", \"false\").json(file_path)\n",
          "count = df.count()\n",
          "print(f\"Records: {count}\")\n",
          "print(f\"Columns: {df.columns}\")\n",
          "\n",
          "result = df.select(\n",
          "    col(\"resourceType\"),\n",
          "    col(\"id\").alias(\"resource_id\"),\n",
          "    to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "    lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "    lit(fname).alias(\"filePath\"),\n",
          "    current_timestamp().alias(\"lastUpdated\")\n",
          ").filter(col(\"resourceType\").isNotNull() & col(\"resource_id\").isNotNull())\n",
          "\n",
          "print(f\"Result columns: {result.columns}\")\n",
          "print(f\"Result count: {result.count()}\")\n",
          "\n",
          "# Try creating table without mergeSchema\n",
          "result.write.mode(\"overwrite\").format(\"delta\").save(target_table)\n",
          "print(\"Write OK\")\n",
          "\n",
          "# Verify\n",
          "v = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"Verified: {v.count()} rows\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Read a second file and append\n",
          "fname2 = \"Condition-5.ndjson\"\n",
          "file_path2 = f\"{source_base}/{fname2}\"\n",
          "print(f\"Reading {fname2}...\")\n",
          "\n",
          "df2 = spark.read.option(\"multiLine\", \"false\").json(file_path2)\n",
          "print(f\"Records: {df2.count()}\")\n",
          "\n",
          "result2 = df2.select(\n",
          "    col(\"resourceType\"),\n",
          "    col(\"id\").alias(\"resource_id\"),\n",
          "    to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "    lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "    lit(fname2).alias(\"filePath\"),\n",
          "    current_timestamp().alias(\"lastUpdated\")\n",
          ").filter(col(\"resourceType\").isNotNull() & col(\"resource_id\").isNotNull())\n",
          "\n",
          "result2.write.mode(\"append\").format(\"delta\").save(target_table)\n",
          "print(\"Append OK\")\n",
          "\n",
          "v2 = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"Total rows: {v2.count()}\")\n",
          "v2.select(\"resourceType\", \"resource_id\").show(5)\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Process all small files (< 200MB)\n",
          "files_to_process = [\n",
          "    \"AllergyIntolerance.ndjson\",\n",
          "    \"Appointment.ndjson\",\n",
          "    \"Condition-10.ndjson\",\n",
          "    \"DiagnosticReport-5.ndjson\",\n",
          "    \"DiagnosticReport.ndjson\",\n",
          "    \"DocumentReference-10.ndjson\",\n",
          "    \"Encounter-1.ndjson\",\n",
          "    \"Encounter-2.ndjson\",\n",
          "    \"Encounter-3.ndjson\",\n",
          "    \"Encounter-4.ndjson\",\n",
          "    \"Goal.ndjson\",\n",
          "    \"Location.1741068704008.ndjson\",\n",
          "    \"Organization.1741068704008.ndjson\",\n",
          "    \"Patient-5.ndjson\",\n",
          "    \"Patient-10.ndjson\",\n",
          "    \"Procedure-10.ndjson\",\n",
          "    \"RiskAssessment.ndjson\",\n",
          "]\n",
          "\n",
          "processed = 0\n",
          "total = 0\n",
          "for fname in files_to_process:\n",
          "    fp = f\"{source_base}/{fname}\"\n",
          "    print(f\"\\n[{processed+1}] {fname}...\", end=\" \")\n",
          "    t0 = time.time()\n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "        c = df.count()\n",
          "        print(f\"{c} recs ({time.time()-t0:.1f}s)\", end=\" \")\n",
          "        r = df.select(\n",
          "            col(\"resourceType\"), col(\"id\").alias(\"resource_id\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            lit(fname).alias(\"filePath\"),\n",
          "            current_timestamp().alias(\"lastUpdated\")\n",
          "        ).filter(col(\"resourceType\").isNotNull())\n",
          "        r.write.mode(\"append\").format(\"delta\").save(target_table)\n",
          "        processed += 1\n",
          "        total += c\n",
          "        print(\"OK\")\n",
          "    except Exception as e:\n",
          "        print(f\"FAIL: {str(e)[:200]}\")\n",
          "\n",
          "print(f\"\\nDone: {processed} files, {total} records total\")\n",
          "\n",
          "v = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"ClinicalFhir total: {v.count()} rows\")\n",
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
    displayName: "healthcare_etl_v2",
    definition: {
      format: "ipynb",
      parts: [{
        path: "notebook-content.ipynb",
        payload: payload,
        payloadType: "InlineBase64"
      }]
    }
  };

  console.log("Creating notebook...");
  const r = await api("POST", "notebooks", body);
  console.log(`Status: ${r.status}`);

  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "healthcare_etl_v2");
  if (nb) {
    console.log(`ID: ${nb.id}`);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
