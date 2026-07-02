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
          "# Populate ClinicalFhir with real data\n",
          "from pyspark.sql.functions import *\n",
          "import time\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "sample_base = f\"{bp}/Files/SampleData/Clinical/FHIR-NDJSON/FHIR-HDS/51KSyntheticPatients\"\n",
          "target = f\"{bp}/Tables/ClinicalFhir\"\n",
          "\n",
          "# Small files only (data is small)\n",
          "files = [\n",
          "    'Patient-5.ndjson',\n",
          "    'AllergyIntolerance-5.ndjson',\n",
          "    'Condition-5.ndjson',\n",
          "    'DiagnosticReport-5.ndjson',\n",
          "    'RiskAssessment.ndjson',\n",
          "    'Location.1741068704008.ndjson',\n",
          "    'Organization.1741068704008.ndjson',\n",
          "    'Patient-10.ndjson',\n",
          "    'Condition-10.ndjson',\n",
          "    'Procedure-10.ndjson',\n",
          "    'DocumentReference-10.ndjson',\n",
          "    'Encounter-1.ndjson',\n",
          "    'Appointment.ndjson',\n",
          "    'Goal.ndjson',\n",
          "]\n",
          "\n",
          "total = 0\n",
          "for i, fname in enumerate(files):\n",
          "    fp = f\"{sample_base}/{fname}\"\n",
          "    t0 = time.time()\n",
          "    try:\n",
          "        df = spark.read.option(\"multiLine\", \"false\").json(fp)\n",
          "        c = df.count()\n",
          "        transformed = df.select(\n",
          "            col(\"id\"),\n",
          "            col(\"resourceType\"),\n",
          "            when(col(\"meta.lastUpdated\").isNotNull(), col(\"meta.lastUpdated\")).otherwise(current_timestamp()).alias(\"lastUpdated\"),\n",
          "            to_json(struct(\"*\")).alias(\"fhirContent\"),\n",
          "            lit(fname).alias(\"filePath\"),\n",
          "            lit(\"FHIR-HDS\").alias(\"sourceSystem\"),\n",
          "            current_timestamp().alias(\"createdDatetime\")\n",
          "        ).filter(col(\"id\").isNotNull() & col(\"resourceType\").isNotNull())\n",
          "        transformed.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").partitionBy(\"resourceType\").save(target)\n",
          "        total += transformed.count()\n",
          "        print(f\"[{i+1}/{len(files)}] {fname}: {c} recs -> {transformed.count()} OK ({time.time()-t0:.1f}s)\")\n",
          "    except Exception as e:\n",
          "        print(f\"[{i+1}/{len(files)}] {fname}: FAIL - {str(e)[:150]}\")\n",
          "\n",
          "print(f\"\\n=== Total: {total} records written ===\")\n",
          "v = spark.read.format(\"delta\").load(target)\n",
          "print(f\"ClinicalFhir now has {v.count()} rows\")\n",
          "v.select(\"resourceType\", \"id\").show(10, truncate=False)\n",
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

  const r = await api("POST", "notebooks", {
    displayName: "etl_populate_clinicalfhir",
    definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] }
  });
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_populate_clinicalfhir");
  if (nb) {
    writeFileSync(join(ROOT, ".populate-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
