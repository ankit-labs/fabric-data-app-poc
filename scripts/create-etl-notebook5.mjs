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
          "# Healthcare ETL - Ingest NDJSON into bronze ClinicalFhir\n",
          "from pyspark.sql.functions import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "silver_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
          "source_base = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "target_table = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "\n",
          "print(f\"Source: {source_base}\")\n",
          "print(f\"Target: {target_table}\")\n",
          "print()\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# First, let's try writing to a temporary table to verify write works\n",
          "print(\"Test write to temp table...\")\n",
          "temp_path = f\"{silver_path}/Tables/_etl_temp_check\"\n",
          "\n",
          "test_data = [(1, \"test\")]\n",
          "test_df = spark.createDataFrame(test_data, [\"id\", \"name\"])\n",
          "test_df.write.mode(\"overwrite\").format(\"delta\").save(temp_path)\n",
          "print(f\"Temp table write OK\")\n",
          "\n",
          "v = spark.read.format(\"delta\").load(temp_path)\n",
          "print(f\"Verified: {v.collect()}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Now read a small NDJSON file with matching schema\n",
          "small_files = [\n",
          "    \"AllergyIntolerance-5.ndjson\",\n",
          "    \"Condition-5.ndjson\",\n",
          "    \"Patient-5.ndjson\",\n",
          "    \"DiagnosticReport-5.ndjson\",\n",
          "    \"RiskAssessment.ndjson\",\n",
          "]\n",
          "\n",
          "all_dfs = []\n",
          "for fname in small_files:\n",
          "    fp = f\"{source_base}/{fname}\"\n",
          "    print(f\"Reading {fname}...\", end=\" \")\n",
          "    df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "    c = df.count()\n",
          "    print(f\"{c} records\")\n",
          "    \n",
          "    # Match ClinicalFhir schema exactly: id, resourceType, lastUpdated, fhirContent, filePath, sourceSystem, createdDatetime\n",
          "    transformed = df.select(\n",
          "        col(\"id\"),\n",
          "        col(\"resourceType\"),\n",
          "        when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "        to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "        lit(fname).alias(\"filePath\"),\n",
          "        lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "        current_timestamp().alias(\"createdDatetime\")\n",
          "    ).filter(col(\"id\").isNotNull() & col(\"resourceType\").isNotNull())\n",
          "    all_dfs.append(transformed)\n",
          "\n",
          "if all_dfs:\n",
          "    combined = all_dfs[0] if len(all_dfs) == 1 else all_dfs[0].unionAll(*all_dfs[1:])\n",
          "    print(f\"\\nCombined: {combined.count()} rows\")\n",
          "    combined.printSchema()\n",
          "    \n",
          "    # Write to ClinicalFhir using overwrite to match partition\n",
          "    print(\"Writing to ClinicalFhir...\")\n",
          "    combined.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target_table)\n",
          "    print(\"Write OK!\")\n",
          "else:\n",
          "    print(\"No data to write\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Verify\n",
          "v = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"\\n=== ClinicalFhir now has {v.count()} rows ===\")\n",
          "v.select(\"resourceType\", \"id\", \"sourceSystem\").show(10, truncate=False)\n",
          "print(f\"Resource types: {v.select('resourceType').distinct().collect()}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Now process remaining small files (< 200MB)\n",
          "more_files = [\n",
          "    \"AllergyIntolerance.ndjson\",\n",
          "    \"Appointment.ndjson\",\n",
          "    \"Condition-10.ndjson\",\n",
          "    \"DiagnosticReport.ndjson\",\n",
          "    \"DocumentReference-10.ndjson\",\n",
          "    \"Encounter-1.ndjson\",\n",
          "    \"Encounter-2.ndjson\",\n",
          "    \"Encounter-3.ndjson\",\n",
          "    \"Encounter-4.ndjson\",\n",
          "    \"Goal.ndjson\",\n",
          "    \"Location.1741068704008.ndjson\",\n",
          "    \"Organization.1741068704008.ndjson\",\n",
          "    \"Patient-10.ndjson\",\n",
          "    \"Procedure-10.ndjson\",\n",
          "]\n",
          "\n",
          "processed = 0\n",
          "total_recs = 0\n",
          "for fname in more_files:\n",
          "    fp = f\"{source_base}/{fname}\"\n",
          "    print(f\"\\n[{processed+1}/{len(more_files)}] {fname}...\", end=\" \")\n",
          "    t0 = time.time()\n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "        c = df.count()\n",
          "        print(f\"{c} recs ({time.time()-t0:.1f}s)\", end=\" \")\n",
          "        \n",
          "        transformed = df.select(\n",
          "            col(\"id\"),\n",
          "            col(\"resourceType\"),\n",
          "            when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(fname).alias(\"filePath\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            current_timestamp().alias(\"createdDatetime\")\n",
          "        ).filter(col(\"id\").isNotNull() & col(\"resourceType\").isNotNull())\n",
          "        \n",
          "        transformed.write.mode(\"append\").format(\"delta\").save(target_table)\n",
          "        processed += 1\n",
          "        total_recs += c\n",
          "        print(\"OK\")\n",
          "    except Exception as e:\n",
          "        print(f\"FAIL: {str(e)[:200]}\")\n",
          "        import traceback\n",
          "        traceback.print_exc()\n",
          "\n",
          "v = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"\\n=== Done: {processed} files, {total_recs} records, table has {v.count()} total ===\")\n",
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
    displayName: "healthcare_etl_v3_fixed",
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
  const nb = (items.data?.value || []).find(n => n.displayName === "healthcare_etl_v3_fixed");
  if (nb) {
    console.log(`ID: ${nb.id}`);
    writeFileSync(join(ROOT, ".etl-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
