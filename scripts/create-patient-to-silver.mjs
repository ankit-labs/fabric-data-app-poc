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
          "# Bronze to Silver - patient only\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
          "\n",
          "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
          "\n",
          "# Step 1: Read ClinicalFhir\n",
          "print(\"Step 1: Reading ClinicalFhir...\")\n",
          "cf = spark.read.format(\"delta\").load(f\"{bp}/Tables/ClinicalFhir\")\n",
          "print(f\"Total: {cf.count()} records\")\n",
          "\n",
          "# Step 2: Filter patients\n",
          "print(\"\\nStep 2: Filter Patient records...\")\n",
          "patients = cf.filter(col(\"resourceType\") == \"Patient\")\n",
          "pc = patients.count()\n",
          "print(f\"Patient count: {pc}\")\n",
          "\n",
          "if pc > 0:\n",
          "    # Step 3: Write directly to Silver Patient table\n",
          "    print(\"\\nStep 3: Writing to Silver Patient...\")\n",
          "    try:\n",
          "        patients.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(f\"{sp}/Tables/Patient\")\n",
          "        print(\"Wrote Patient records to Silver\")\n",
          "    except Exception as e:\n",
          "        print(f\"Write to Patient failed: {e}\")\n",
          "        # Try writing to a NEW table instead\n",
          "        patients.write.mode(\"overwrite\").format(\"delta\").save(f\"{sp}/Tables/PatientFromBronze\")\n",
          "        print(\"Wrote to PatientFromBronze instead\")\n",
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

  console.log("Creating...");
  await api("POST", "notebooks", {
    displayName: "etl_patients_to_silver",
    definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] }
  });
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_patients_to_silver");
  if (nb) {
    writeFileSync(join(ROOT, ".patient-to-silver-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
