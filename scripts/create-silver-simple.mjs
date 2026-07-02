import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function api(method, path, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/${path}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${t.fabric}`, "Content-Type": "application/json" } };
    const r = https.request(opts, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => { try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null }); } catch { resolve({ ok: false, status: res.statusCode, raw: d.slice(0, 500) }); } });
    });
    r.on("error", (e) => resolve({ error: e.message }));
    r.setTimeout(120000);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  // Simple, single-cell notebook per resource type to avoid complex SQL issues
  const cells = [{
    cell_type: "code",
    source: [
      "# Delete old tables then load fresh\n",
      "from pyspark.sql.functions import *\n",
      "from pyspark.sql.types import *\n",
      "import time\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
      "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
      "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
      "\n",
      "def jget(path): return get_json_object(col(\"fhirContent\"), path)\n",
      "\n",
      "# Use Spark API for each resource type - simpler than SQL strings\n",
      "cf = spark.read.format(\"delta\").load(f\"{bp}/Tables/ClinicalFhir\")\n",
      "print(f\"ClinicalFhir: {cf.count()} total\")\n",
      "\n",
      "resource_map = {\n",
      "    \"Patient\": [\"gender\", \"birthDate\", \"deceasedBoolean\", \"multipleBirthBoolean\", \"active\"],\n",
      "    \"Encounter\": [\"status\"],\n",
      "    \"Condition\": [],\n",
      "    \"AllergyIntolerance\": [\"type\", \"criticality\"],\n",
      "    \"Procedure\": [\"status\"],\n",
      "    \"Observation\": [\"status\", \"valueString\"],\n",
      "    \"DiagnosticReport\": [\"status\", \"conclusion\"],\n",
      "}\n",
      "\n",
      "for rt in resource_map:\n",
      "    print(f\"\\nProcessing {rt}...\", end=\" \", flush=True)\n",
      "    t0 = time.time()\n",
      "    try:\n",
      "        subset = cf.filter(col(\"resourceType\") == rt)\n",
      "        \n",
      "        # Start with base columns\n",
      "        cols = [\n",
      "            col(\"id\"),\n",
      "            col(\"resourceType\"),\n",
      "            col(\"lastUpdated\").alias(\"msftModifiedDatetime\"),\n",
      "        ]\n",
      "        \n",
      "        # Add extracted fields\n",
      "        flat_fields = resource_map[rt]\n",
      "        for field in flat_fields:\n",
      "            cols.append(jget(f\"$.{field}\").alias(field))\n",
      "        \n",
      "        # Add JSON string fields for complex types\n",
      "        cols.append(jget(\"$.name\").alias(\"name_string\"))\n",
      "        cols.append(jget(\"$.address\").alias(\"address_string\"))\n",
      "        cols.append(jget(\"$.telecom\").alias(\"telecom_string\"))\n",
      "        cols.append(jget(\"$.identifier\").alias(\"identifier_string\"))\n",
      "        cols.append(jget(\"$.code\").alias(\"code_string\"))\n",
      "        cols.append(jget(\"$.subject\").alias(\"subject_string\"))\n",
      "        cols.append(jget(\"$.encounter\").alias(\"encounter_string\"))\n",
      "        cols.append(jget(\"$.category\").alias(\"category_string\"))\n",
      "        \n",
      "        df = subset.select(cols)\n",
      "        rc = df.count()\n",
      "        \n",
      "        if rc > 0:\n",
      "            target = f\"{sp}/Tables/{rt}\"\n",
      "            df.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\", \"true\").save(target)\n",
      "            vc = spark.read.format(\"delta\").load(target).count()\n",
      "            print(f\"{rc} recs -> {vc} in Silver ({time.time()-t0:.1f}s)\")\n",
      "        else:\n",
      "            print(f\"0 records, skipped\")\n",
      "    except Exception as e:\n",
      "        print(f\"FAILED: {str(e)[:150]}\")\n",
      "        import traceback; traceback.print_exc()\n",
      "\n",
      "print(\"\\nDone!\")\n",
    ],
  }];

  const notebookContent = {
    cells,
    metadata: { kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" }, language_info: { name: "python", version: "3.10" } },
    nbformat: 4, nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(notebookContent), "utf-8").toString("base64");
  const body = { displayName: "etl_silver_load_simple", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } };

  console.log("Creating...");
  const r = await api("POST", "notebooks", body);
  console.log(`Create: ${r.status}`);
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_silver_load_simple");
  if (nb) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.silver-simple-nb-id.txt", nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(console.error);
