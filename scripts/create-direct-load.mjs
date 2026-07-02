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
  // Strategy: Read NDJSON, transform to match bronze ClinicalFhir schema, write to a NEW location
  // Then delete the old ClinicalFhir and rename/move the new one
  // Actually simpler: just overwrite with the correct partitioned schema
  
  const notebookContent = {
    cells: [
      {
        cell_type: "code",
        source: [
          "# Direct load: NDJSON to bronze ClinicalFhir\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "source_base = f\"{bronze_path}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "target = f\"{bronze_path}/Tables/ClinicalFhir\"\n",
          "\n",
          "# Load all small NDJSON files and create the ClinicalFhir table from scratch\n",
          "# Using the same schema and partition as the original\n",
          "\n",
          "small_files = [\n",
          "    \"AllergyIntolerance-5.ndjson\",\n",
          "    \"Condition-5.ndjson\",\n",
          "    \"Patient-5.ndjson\",\n",
          "    \"DiagnosticReport-5.ndjson\",\n",
          "    \"RiskAssessment.ndjson\",\n",
          "    \"Location.1741068704008.ndjson\",\n",
          "    \"Organization.1741068704008.ndjson\",\n",
          "]\n",
          "\n",
          "all_dfs = []\n",
          "for fname in small_files:\n",
          "    fp = f\"{source_base}/{fname}\"\n",
          "    df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "    transformed = df.select(\n",
          "        col(\"id\"),\n",
          "        col(\"resourceType\"),\n",
          "        when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "        to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "        lit(f\"SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients/{fname}\").alias(\"filePath\"),\n",
          "        lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "        current_timestamp().alias(\"createdDatetime\")\n",
          "    ).filter(col(\"id\").isNotNull() & col(\"resourceType\").isNotNull())\n",
          "    all_dfs.append(transformed)\n",
          "\n",
          "combined = all_dfs[0]\n",
          "for d in all_dfs[1:]:\n",
          "    combined = combined.unionByName(d)\n",
          "\n",
          "print(f\"Total records to write: {combined.count()}\")\n",
          "print(f\"Schema: {combined.schema}\")\n",
          "print(f\"Distinct resource types: {[r.resourceType for r in combined.select('resourceType').distinct().collect()]}\")\n",
          "\n",
          "# Write with partition by resourceType to match existing schema\n",
          "print(\"\\nWriting to ClinicalFhir...\")\n",
          "combined.write.mode(\"overwrite\").format(\"delta\").partitionBy(\"resourceType\").save(target)\n",
          "print(\"Write OK!\")\n",
          "\n",
          "# Verify\n",
          "v = spark.read.format(\"delta\").load(target)\n",
          "print(f\"\\nClinicalFhir now has {v.count()} rows\")\n",
          "v.select(\"resourceType\", \"id\").show(10, truncate=False)\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Now process remaining files\n",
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
          "    \"Patient-10.ndjson\",\n",
          "    \"Procedure-10.ndjson\",\n",
          "]\n",
          "\n",
          "processed = 0\n",
          "total = 0\n",
          "for fname in more_files:\n",
          "    fp = f\"{source_base}/{fname}\"\n",
          "    print(f\"\\n[{processed+1}] {fname}...\", end=\" \")\n",
          "    t0 = time.time()\n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "        c = df.count()\n",
          "        print(f\"{c} recs ({time.time()-t0:.1f}s)\", end=\" \")\n",
          "        r = df.select(\n",
          "            col(\"id\"), col(\"resourceType\"),\n",
          "            when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(fname).alias(\"filePath\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            current_timestamp().alias(\"createdDatetime\")\n",
          "        ).filter(col(\"id\").isNotNull() & col(\"resourceType\").isNotNull())\n",
          "        r.write.mode(\"append\").format(\"delta\").save(target)\n",
          "        processed += 1\n",
          "        total += c\n",
          "        print(\"OK\")\n",
          "    except Exception as e:\n",
          "        print(f\"FAIL: {str(e)[:200]}\")\n",
          "\n",
          "print(f\"\\n=== Done: {processed} files, {total} records ===\")\n",
          "v = spark.read.format(\"delta\").load(target)\n",
          "print(f\"ClinicalFhir total: {v.count()} rows\")\n",
        ],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "print(\"\\n=== Bronze Ingestion Complete ===\")\n",
          "print(\"Next: trigger bronze_silver_flatten notebook\")\n",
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
    displayName: "healthcare_etl_direct_load",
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
  const nb = (items.data?.value || []).find(n => n.displayName === "healthcare_etl_direct_load");
  if (nb) {
    writeFileSync(join(ROOT, ".direct-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
