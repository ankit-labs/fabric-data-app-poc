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
          "# Bronze to Silver - Custom Transformation\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "import json\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "\n",
          "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
          "source = f\"{bp}/Tables/ClinicalFhir\"\n",
          "\n",
          "# Read ClinicalFhir\n",
          "print(\"Reading ClinicalFhir...\")\n",
          "df = spark.read.format(\"delta\").load(source)\n",
          "print(f\"Total records: {df.count()}\")\n",
          "df.select(\"resourceType\").groupBy(\"resourceType\").count().orderBy(\"count\", ascending=False).show(truncate=False)\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Transform Patient resources to Silver Patient schema\n",
          "print(\"\\n=== Processing: Patient ===\")\n",
          "patient_silver = f\"{sp}/Tables/Patient\"\n",
          "\n",
          "patient_df = df.filter(col(\"resourceType\") == \"Patient\")\n",
          "pc = patient_df.count()\n",
          "print(f\"Patient records: {pc}\")\n",
          "\n",
          "if pc > 0:\n",
          "    # Parse the fhirContent JSON and extract key fields\n",
          "    parsed = patient_df.select(\n",
          "        col(\"id\"),\n",
          "        col(\"resourceType\"),\n",
          "        col(\"lastUpdated\").alias(\"msftModifiedDatetime\"),\n",
          "        lit(\"1\").alias(\"versionId\"),\n",
          "        col(\"sourceSystem\").alias(\"msftSourceSystem\"),\n",
          "        col(\"filePath\").alias(\"msftFilePath\"),\n",
          "        col(\"fhirContent\").alias(\"resourceContent\"),\n",
          "        from_json(col(\"fhirContent\"), \"gender STRING, birthDate STRING, deceasedDateTime STRING, deceasedBoolean BOOLEAN, multipleBirthBoolean BOOLEAN, multipleBirthInteger INT\").alias(\"r\")\n",
          "    ).select(\n",
          "        \"*\",\n",
          "        col(\"r.gender\"),\n",
          "        col(\"r.birthDate\"),\n",
          "        col(\"r.deceasedDateTime\"),\n",
          "        col(\"r.deceasedBoolean\"),\n",
          "        col(\"r.multipleBirthBoolean\"),\n",
          "        col(\"r.multipleBirthInteger\"),\n",
          "    ).drop(\"r\")\n",
          "    \n",
          "    print(f\"Schema: {parsed.schema}\")\n",
          "    parsed.show(2, truncate=False, vertical=True)\n",
          "    \n",
          "    # Write to Silver Patient table\n",
          "    parsed.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(patient_silver)\n",
          "    print(\"Write OK\")\n",
          "    \n",
          "    # Verify\n",
          "    v = spark.read.format(\"delta\").load(patient_silver)\n",
          "    print(f\"Silver Patient now has {v.count()} rows\")\n",
          "    v.printSchema()\n",
          "else:\n",
          "    print(\"No Patient records found\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Transform Condition, Encounter, AllergyIntolerance resources\n",
          "resource_configs = [\n",
          "    (\"Condition\", \"clinicalStatus STRING, verificationStatus STRING, category STRING, severity STRING, code STRING, subject STRING, onsetDateTime STRING, abatementDateTime STRING, recordedDate STRING\"),\n",
          "    (\"Encounter\", \"status STRING, class STRING, type STRING, subject STRING, participant STRING, period STRING, location STRING, serviceType STRING, priority STRING\"),\n",
          "    (\"AllergyIntolerance\", \"clinicalStatus STRING, verificationStatus STRING, type STRING, category STRING, criticality STRING, code STRING, patient STRING, onsetString STRING, recordedDate STRING, lastOccurrence STRING\"),\n",
          "    (\"DiagnosticReport\", \"status STRING, category STRING, code STRING, subject STRING, encounter STRING, issued STRING, effectiveDateTime STRING\"),\n",
          "    (\"Procedure\", \"status STRING, category STRING, code STRING, subject STRING, encounter STRING, performedString STRING, performedDateTime STRING, location STRING\"),\n",
          "    (\"Observation\", \"status STRING, category STRING, code STRING, subject STRING, encounter STRING, effectiveDateTime STRING, issued STRING, valueString STRING, valueQuantity STRING, interpretation STRING, referenceRange STRING\"),\n",
          "]\n",
          "\n",
          "for rt, schema_str in resource_configs:\n",
          "    print(f\"\\n=== Processing: {rt} ===\")\n",
          "    silver_path = f\"{sp}/Tables/{rt}\"\n",
          "    \n",
          "    subset = df.filter(col(\"resourceType\") == rt)\n",
          "    c = subset.count()\n",
          "    print(f\"Records: {c}\")\n",
          "    \n",
          "    if c > 0:\n",
          "        try:\n",
          "            parsed = subset.select(\n",
          "                col(\"id\"),\n",
          "                col(\"resourceType\"),\n",
          "                col(\"lastUpdated\").alias(\"msftModifiedDatetime\"),\n",
          "                lit(\"1\").alias(\"versionId\"),\n",
          "                col(\"sourceSystem\").alias(\"msftSourceSystem\"),\n",
          "                col(\"filePath\").alias(\"msftFilePath\"),\n",
          "                col(\"fhirContent\").alias(\"resourceContent\"),\n",
          "            )\n",
          "            \n",
          "            parsed.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(silver_path)\n",
          "            print(f\"  Write OK\")\n",
          "            \n",
          "            v = spark.read.format(\"delta\").load(silver_path)\n",
          "            print(f\"  Silver.{rt} now has {v.count()} rows\")\n",
          "        except Exception as e:\n",
          "            print(f\"  FAILED: {str(e)[:200]}\")\n",
          "    else:\n",
          "        print(f\"  Skipping {rt}: no records\")\n",
          "\n",
          "print(\"\\n=== Bronze to Silver Complete ===\")\n",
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

  console.log("Creating bronze-to-silver notebook...");
  await api("POST", "notebooks", {
    displayName: "etl_bronze_to_silver",
    definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] }
  });
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_bronze_to_silver");
  if (nb) {
    writeFileSync(join(ROOT, ".bronze-silver-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
