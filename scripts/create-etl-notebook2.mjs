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
          "# Healthcare MSFT ETL - Step 1: Ingest NDJSON into bronze ClinicalFhir\n",
          "# Processes files individually to avoid memory issues with multi-GB files\n",
          "\n",
          "from pyspark.sql.functions import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "source_dir = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "target_table = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "\n",
          "print(f\"Source: {source_dir}\")\n",
          "print(f\"Target: {target_table}\")\n",
          "\n",
          "# List all NDJSON files using Hadoop FS\n",
          "from py4j.java_gateway import java_import\n",
          "java_import(spark._jvm, \"org.apache.hadoop.fs.Path\")\n",
          "java_import(spark._jvm, \"org.apache.hadoop.fs.FileSystem\")\n",
          "\n",
          "hadoop_conf = spark._jsc.hadoopConfiguration()\n",
          "path_obj = spark._jvm.Path(source_dir)\n",
          "fs = path_obj.getFileSystem(hadoop_conf)\n",
          "file_statuses = fs.listStatus(path_obj)\n",
          "\n",
          "files = [(str(f.getPath().getName()), f.getLen()) for f in file_statuses if f.getPath().getName().endswith('.ndjson')]\n",
          "files.sort(key=lambda x: x[1])  # Sort by size ascending\n",
          "\n",
          "print(f\"\\nFound {len(files)} NDJSON files:\")\n",
          "for name, size in files:\n",
          "    print(f\"  {name}: {size / 1024 / 1024:.1f}MB\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Process files up to 200MB each (total < 2GB)\n",
          "LIMIT_GB = 2.0\n",
          "total_bytes = 0\n",
          "processed = 0\n",
          "\n",
          "for name, size in files:\n",
          "    if size > 200 * 1024 * 1024:\n",
          "        print(f\"Skipping {name} ({size/1024/1024:.1f}MB > 200MB)\")\n",
          "        continue\n",
          "    if total_bytes + size > LIMIT_GB * 1024 * 1024 * 1024:\n",
          "        print(f\"Stopping: total would exceed {LIMIT_GB}GB\")\n",
          "        break\n",
          "    \n",
          "    file_path = f\"{source_dir}/{name}\"\n",
          "    print(f\"\\nReading {name}...\", end=\" \")\n",
          "    t0 = time.time()\n",
          "    \n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(file_path)\n",
          "        count = df.count()\n",
          "        print(f\"{count} records in {time.time()-t0:.1f}s\")\n",
          "        \n",
          "        # Add metadata columns\n",
          "        result = df.select(\n",
          "            col(\"resourceType\"),\n",
          "            col(\"id\").alias(\"resource_id\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            lit(file_path).alias(\"filePath\"),\n",
          "            current_timestamp().alias(\"lastUpdated\")\n",
          "        ).dropna(subset=[\"resourceType\", \"resource_id\"])\n",
          "        \n",
          "        # Write to delta\n",
          "        result.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target_table)\n",
          "        total_bytes += size\n",
          "        processed += 1\n",
          "        print(f\"  Written OK\")\n",
          "    except Exception as e:\n",
          "        print(f\"FAILED: {str(e)[:200]}\")\n",
          "\n",
          "print(f\"\\n=== Summary: {processed} files processed, {total_bytes/1024/1024:.1f}MB total ===\")\n",
          "\n",
          "# Verify\n",
          "verify = spark.read.format(\"delta\").load(target_table)\n",
          "print(f\"Total rows in ClinicalFhir: {verify.count()}\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "print(\"\\n=== Bronze FHIR Ingestion Complete ===\")\n",
          "print(\"Next: Run bronze_silver_flatten to transform to silver FHIR tables\")\n",
          "print(\"Then: Run omop_silver_gold_transformation for OMOP CDM\")\n",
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
  console.log(JSON.stringify(r.data || r.raw).slice(0, 300));
}

main().catch(e => console.error(e));
