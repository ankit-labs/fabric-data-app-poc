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
          "# Direct: NDJSON to Silver FHIR tables and Gold OMOP\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "import time, json\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "gold_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
          "\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "silver_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
          "gold_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{gold_id}\"\n",
          "sample_base = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "\n",
          "print(\"=== Direct FHIR to Silver ===\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Step 1: Read Patient NDJSON file and write to Silver Patient table\n",
          "print(\"Step 1: Loading Patient data...\")\n",
          "patient_path = f\"{sample_base}/Patient-5.ndjson\"\n",
          "df = spark.read.option(\"multiLine\", \"false\").json(patient_path)\n",
          "print(f\"  Read {df.count()} Patient records\")\n",
          "\n",
          "# Flatten FHIR Patient to match Silver Patient schema\n",
          "patient_df = df.select(\n",
          "    col(\"id\"),\n",
          "    col(\"resourceType\"),\n",
          "    col(\"meta.lastUpdated\").alias(\"msftModifiedDatetime\"),\n",
          "    col(\"meta.versionId\"),\n",
          "    col(\"meta.source\").alias(\"msftSourceSystem\"),\n",
          "    col(\"gender\"),\n",
          "    col(\"birthDate\"),\n",
          "    col(\"deceasedDateTime\"),\n",
          "    col(\"deceasedBoolean\"),\n",
          "    col(\"multipleBirthBoolean\"),\n",
          "    col(\"multipleBirthInteger\"),\n",
          "    lit(patient_path).alias(\"msftFilePath\"),\n",
          "    to_json(col(\"name\")).alias(\"name\"),\n",
          "    to_json(col(\"address\")).alias(\"address\"),\n",
          "    to_json(col(\"telecom\")).alias(\"telecom\"),\n",
          "    to_json(col(\"identifier\")).alias(\"identifier\"),\n",
          "    to_json(struct(\"*\")).alias(\"resourceContent\")\n",
          ")\n",
          "\n",
          "target = f\"{silver_path}/Tables/Patient\"\n",
          "print(f\"  Writing to {target}...\")\n",
          "patient_df.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target)\n",
          "\n",
          "v = spark.read.format(\"delta\").load(target)\n",
          "print(f\"  Silver Patient now has {v.count()} rows\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Step 2: Load Condition, Observation, AllergyIntolerance etc\n",
          "fhir_types = [\n",
          "    (\"Condition-5.ndjson\", \"Condition\"),\n",
          "    (\"AllergyIntolerance-5.ndjson\", \"AllergyIntolerance\"),\n",
          "]\n",
          "\n",
          "for fname, resource_type in fhir_types:\n",
          "    fp = f\"{sample_base}/{fname}\"\n",
          "    print(f\"\\n[{resource_type}] Reading {fname}...\")\n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "        c = df.count()\n",
          "        print(f\"  {c} records\")\n",
          "        \n",
          "        out = df.select(\n",
          "            col(\"id\"),\n",
          "            col(\"resourceType\"),\n",
          "            col(\"meta.lastUpdated\").alias(\"msftModifiedDatetime\"),\n",
          "            col(\"meta.versionId\"),\n",
          "            col(\"meta.source\").alias(\"msftSourceSystem\"),\n",
          "            lit(fp).alias(\"msftFilePath\"),\n",
          "            to_json(struct(\"*\")).alias(\"resourceContent\"),\n",
          "            to_json(col(\"code\")).alias(\"code\"),\n",
          "            to_json(col(\"subject\")).alias(\"subject\"),\n",
          "            to_json(col(\"clinicalStatus\")).alias(\"clinicalStatus\"),\n",
          "        )\n",
          "        \n",
          "        starget = f\"{silver_path}/Tables/{resource_type}\"\n",
          "        out.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(starget)\n",
          "        \n",
          "        v = spark.read.format(\"delta\").load(starget)\n",
          "        print(f\"  Silver {resource_type} now has {v.count()} rows\")\n",
          "    except Exception as e:\n",
          "        print(f\"  FAILED: {str(e)[:200]}\")\n",
          "        import traceback\n",
          "        traceback.print_exc()\n",
          "\n",
          "print(\"\\n=== Done ===\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Summary\n",
          "for tbl in ['Patient', 'Condition', 'AllergyIntolerance']:\n",
          "    try:\n",
          "        v = spark.read.format(\"delta\").load(f\"{silver_path}/Tables/{tbl}\")\n",
          "        print(f\"Silver.{tbl}: {v.count()} rows\")\n",
          "    except:\n",
          "        print(f\"Silver.{tbl}: not found\")\n",
          "\n",
          "print(\"\\nNow run healthcare1_msft_omop_silver_gold_transformation for OMOP\")\n",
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
    displayName: "healthcare_etl_silver_direct",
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
  const nb = (items.data?.value || []).find(n => n.displayName === "healthcare_etl_silver_direct");
  if (nb) {
    writeFileSync(join(ROOT, ".silver-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
