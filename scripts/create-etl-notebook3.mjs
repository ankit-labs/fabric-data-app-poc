#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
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
          "# Processes files individually in batches to avoid memory issues\n",
          "\n",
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
          "print(f\"Target: {target_table}\")\n",
          "\n",
          "# Known files with sizes < 200MB (safe to process)\n",
          "files_to_process = [\n",
          "    \"AllergyIntolerance-5.ndjson\",\n",
          "    \"AllergyIntolerance.ndjson\",\n",
          "    \"Appointment.ndjson\",\n",
          "    \"Condition-5.ndjson\",\n",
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
          "    \"Practitioner.1741068704008.ndjson\",\n",
          "    \"PractitionerRole.1741068704008.ndjson\",\n",
          "    \"Procedure-10.ndjson\",\n",
          "    \"RiskAssessment.ndjson\",\n",
          "]\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Process each file individually\n",
          "processed = 0\n",
          "total_records = 0\n",
          "\n",
          "for fname in files_to_process:\n",
          "    file_path = f\"{source_base}/{fname}\"\n",
          "    print(f\"\\n[{processed+1}/{len(files_to_process)}] {fname}...\", end=\" \")\n",
          "    t0 = time.time()\n",
          "    \n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(file_path)\n",
          "        count = df.count()\n",
          "        print(f\"{count} records ({time.time()-t0:.1f}s)\")\n",
          "        \n",
          "        # Add metadata and flatten\n",
          "        result = df.select(\n",
          "            col(\"resourceType\"),\n",
          "            col(\"id\").alias(\"resource_id\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            lit(fname).alias(\"filePath\"),\n",
          "            current_timestamp().alias(\"lastUpdated\")\n",
          "        ).filter(col(\"resourceType\").isNotNull() & col(\"resource_id\").isNotNull())\n",
          "        \n",
          "        result.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target_table)\n",
          "        processed += 1\n",
          "        total_records += count\n",
          "        print(f\"  -> appended to ClinicalFhir\")\n",
          "    except Exception as e:\n",
          "        print(f\"FAILED: {str(e)[:300]}\")\n",
          "\n",
          "print(f\"\\n=== Summary ===\")\n",
          "print(f\"Files processed: {processed}/{len(files_to_process)}\")\n",
          "print(f\"Total records ingested: {total_records}\")\n",
          "\n",
          "# Verify\n",
          "print(f\"\\nVerifying ClinicalFhir...\")\n",
          "verify = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"Total rows: {verify.count()}\")\n",
          "print(f\"Resource types: {verify.select(\"resourceType\").distinct().collect()}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "print(\"\\n=== Bronze FHIR Ingestion Complete ===\")\n",
          "print(\"Now trigger: healthcare1_msft_bronze_silver_flatten to transform to silver FHIR tables\")\n",
          "print(\"Then: healthcare1_msft_omop_silver_gold_transformation for OMOP CDM\")\n",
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
    displayName: "healthcare_etl_ingest_clinicalfhir",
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
  if (r.ok) console.log("Created successfully");
  else console.log(JSON.stringify(r.data || r.raw).slice(0, 300));
}

main().catch(e => console.error(e));
