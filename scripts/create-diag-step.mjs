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
      res.on("end", () => {
        try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null }); }
        catch { resolve({ ok: false, status: res.statusCode, raw: d.slice(0, 500) }); }
      });
    });
    r.on("error", (e) => resolve({ error: e.message }));
    r.setTimeout(120000);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  const cells = [];
  
  // Cell 1: Read and basic test
  cells.push({
    cell_type: "code",
    source: [
      "# Step-by-step diagnostic\n",
      "from pyspark.sql.functions import *\n",
      "import time, traceback\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
      "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
      "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
      "\n",
      "print(\"Step 1: Read ClinicalFhir...\")\n",
      "t0 = time.time()\n",
      "cf = spark.read.format(\"delta\").load(f\"{bp}/Tables/ClinicalFhir\")\n",
      "c = cf.count()\n",
      "print(f\"  OK: {c} records ({time.time()-t0:.1f}s)\")\n",
      "cf.createOrReplaceTempView(\"cf\")\n",
    ],
  });

  // Cell 2: Test get_json_object
  cells.push({
    cell_type: "code",
    source: [
      "print(\"Step 2: Test get_json_object...\")\n",
      "t0 = time.time()\n",
      "try:\n",
      "    d = spark.sql(\"SELECT id, get_json_object(fhirContent, '$.gender') AS gender FROM cf WHERE resourceType='Patient' LIMIT 3\")\n",
      "    d.show(truncate=False)\n",
      "    print(f\"  OK ({time.time()-t0:.1f}s)\")\n",
      "except Exception as e:\n",
      "    print(f\"  FAILED: {e}\")\n",
      "    traceback.print_exc()\n",
    ],
  });

  // Cell 3: Test write to Silver as new table
  cells.push({
    cell_type: "code",
    source: [
      "print(\"Step 3: Test write to Silver...\")\n",
      "t0 = time.time()\n",
      "try:\n",
      "    d = spark.sql(\"SELECT id, resourceType FROM cf WHERE resourceType='Patient' LIMIT 100\")\n",
      "    c = d.count()\n",
      "    d.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\", \"true\").save(f\"{sp}/Tables/PatientTest\")\n",
      "    print(f\"  Wrote {c} rows to Silver/PatientTest ({time.time()-t0:.1f}s)\")\n",
      "    v = spark.read.format(\"delta\").load(f\"{sp}/Tables/PatientTest\")\n",
      "    print(f\"  Verified: {v.count()} rows\")\n",
      "except Exception as e:\n",
      "    print(f\"  FAILED: {e}\")\n",
      "    traceback.print_exc()\n",
    ],
  });

  // Cell 4: Test write to existing Silver/Patient
  cells.push({
    cell_type: "code",
    source: [
      "print(\"Step 4: Test write to existing Silver/Patient...\")\n",
      "t0 = time.time()\n",
      "try:\n",
      "    d = spark.sql(\"SELECT id, resourceType FROM cf WHERE resourceType='Patient' LIMIT 10\")\n",
      "    d.write.mode(\"append\").format(\"delta\").option(\"mergeSchema\", \"true\").save(f\"{sp}/Tables/Patient\")\n",
      "    print(f\"  OK ({time.time()-t0:.1f}s)\")\n",
      "    v = spark.read.format(\"delta\").load(f\"{sp}/Tables/Patient\")\n",
      "    print(f\"  Silver.Patient: {v.count()} rows\")\n",
      "except Exception as e:\n",
      "    print(f\"  FAILED: {e}\")\n",
      "    traceback.print_exc()\n",
    ],
  });

  // Cell 5: Full Patient query
  cells.push({
    cell_type: "code",
    source: [
      "print(\"Step 5: Complex Patient query...\")\n",
      "t0 = time.time()\n",
      "try:\n",
      "    d = spark.sql(f\"\"\"\n",
      "      SELECT id, resourceType,\n",
      "        get_json_object(fhirContent, '$.gender') AS gender,\n",
      "        get_json_object(fhirContent, '$.birthDate') AS birthDate,\n",
      "        CASE WHEN get_json_object(fhirContent, '$.birthDate') IS NOT NULL \n",
      "             AND get_json_object(fhirContent, '$.birthDate') != ''\n",
      "        THEN CAST(get_json_object(fhirContent, '$.birthDate') AS timestamp) \n",
      "        ELSE NULL END AS birthDateTs\n",
      "      FROM cf WHERE resourceType='Patient'\"\"\")\n",
      "    d.show(3, truncate=False)\n",
      "    c = d.count()\n",
      "    print(f\"  OK: {c} rows ({time.time()-t0:.1f}s)\")\n",
      "except Exception as e:\n",
      "    print(f\"  FAILED: {e}\")\n",
      "    traceback.print_exc()\n",
    ],
  });

  // Cell 6: Summary
  cells.push({
    cell_type: "code",
    source: [
      "print(\"=== All steps complete ===\")\n",
      "for tbl in ['PatientTest', 'Patient']:\n",
      "    try:\n",
      "        c = spark.read.format('delta').load(f'{sp}/Tables/{tbl}').count()\n",
      "        print(f\"  Silver.{tbl}: {c} rows\")\n",
      "    except Exception as e:\n",
      "        print(f\"  Silver.{tbl}: ERROR {str(e)[:60]}\")\n",
    ],
  });

  const notebookContent = {
    cells,
    metadata: {
      kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" },
      language_info: { name: "python", version: "3.10" }
    },
    nbformat: 4,
    nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(notebookContent), "utf-8").toString("base64");
  const body = { displayName: "etl_diag_step_by_step", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } };

  console.log("Creating diagnostic...");
  const r = await api("POST", "notebooks", body);
  console.log(`Create: ${r.status}`);
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_diag_step_by_step");
  if (nb) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.diag-step-nb-id.txt", nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(console.error);
