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
        const loc = res.headers["location"];
        try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null, location: loc }); }
        catch { resolve({ ok: false, status: res.statusCode, raw: d.slice(0, 500), location: loc }); }
      });
    });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  // Create a notebook definition in ipynb format
  const notebookContent = {
    cells: [
      {
        cell_type: "code",
        source: [
          "# Healthcare MSFT ETL - Direct data load\n",
          "# This notebook reads NDJSON data from bronze SampleData and loads it into silver FHIR tables\n",
          "\n",
          "from pyspark.sql import SparkSession\n",
          "from pyspark.sql.functions import *\n",
          "import json\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_lh = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "silver_lh = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "gold_lh = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
          "\n",
          "print(\"Using workspace: \" + ws_id)\n",
          "print(\"Bronze: \" + bronze_lh)\n",
          "print(\"Silver: \" + silver_lh)\n",
          "print(\"Gold: \" + gold_lh)\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Attach Lakehouses\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_lh}\"\n",
          "silver_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_lh}\"\n",
          "gold_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{gold_lh}\"\n",
          "\n",
          "# List NDJSON files in SampleData\n",
          "sample_path = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "print(f\"Reading from: {sample_path}\")\n",
          "\n",
          "# Read a single small NDJSON file to verify access\n",
          "df = spark.read.json(f\"{sample_path}/AllergyIntolerance-5.ndjson\")\n",
          "print(f\"Schema: {df.schema}\")\n",
          "df.show(1, truncate=False)\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Read ALL NDJSON files and write to ClinicalFhir delta table\n",
          "from pyspark.sql.types import *\n",
          "\n",
          "print(\"\\n=== Reading all NDJSON files ===\")\n",
          "raw_df = spark.read.json(sample_path)\n",
          "print(f\"Total records: {raw_df.count()}\")\n",
          "print(f\"Schema: {raw_df.schema}\")\n",
          "\n",
          "# Filter to just FHIR resources\n",
          "fhir_df = raw_df.select(\n",
          "    col(\"resourceType\"),\n",
          "    col(\"id\").alias(\"resource_id\"),\n",
          "    to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "    lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "    input_file_name().alias(\"filePath\"),\n",
          "    current_timestamp().alias(\"lastUpdated\")\n",
          ")\n",
          "\n",
          "print(f\"FHIR records: {fhir_df.count()}\")\n",
          "\n",
          "# Write to bronze ClinicalFhir\n",
          "bronze_target = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "fhir_df.write.mode(\"overwrite\").format(\"delta\").save(bronze_target)\n",
          "print(f\"Written to {bronze_target}\")\n",
          "\n",
          "# Verify\n",
          "verify_df = spark.read.format(\"delta\").load(bronze_target)\n",
          "print(f\"Verified rows in ClinicalFhir: {verify_df.count()}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "print(\"\\n=== Bronze FHIR ingestion complete ===\")\n",
          "print(\"Now you can run bronze_silver_flatten and omop_silver_gold_transformation\")\n",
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
    displayName: "healthcare_etl_loader",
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
  if (r.ok) {
    console.log(`Created: ${JSON.stringify(r.data)}`);
  } else if (r.location) {
    console.log(`Accepted: ${r.location}`);
  } else {
    console.log(`Response: ${JSON.stringify(r.data || r.raw)}`);
  }
}

main().catch(e => console.error(e));
