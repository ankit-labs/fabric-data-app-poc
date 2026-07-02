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
          "# Diagnose write behavior\n",
          "from pyspark.sql.functions import *\n",
          "from pyspark.sql.types import *\n",
          "\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "bronze_path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
          "\n",
          "print(\"=\"*60)\n",
          "print(\"DIAGNOSTIC: WRITE BEHAVIOR\")\n",
          "print(\"=\"*60)\n",
          "\n",
          "# 1. Create simple test data\n",
          "print(\"\\n[1] Create test data...\")\n",
          "data = [(1, \"Alice\"), (2, \"Bob\"), (3, \"Charlie\")]\n",
          "schema = StructType([\n",
          "    StructField(\"id\", IntegerType(), True),\n",
          "    StructField(\"name\", StringType(), True)\n",
          "])\n",
          "df = spark.createDataFrame(data, schema)\n",
          "print(f\"  Created DF with {df.count()} rows\")\n",
          "\n",
          "# 2. Check if Tables/ exists\n",
          "print(\"\\n[2] Check if bronze Lakehouse Tables dir exists...\")\n",
          "try:\n",
          "    tables_dir = f\"{bronze_path}/Tables\"\n",
          "    files = spark._jvm.org.apache.hadoop.fs.Path(tables_dir).getFileSystem(spark._jsc.hadoopConfiguration()).listStatus(spark._jvm.org.apache.hadoop.fs.Path(tables_dir))\n",
          "    print(f\"  Tables dir OK! Found {len(files)} items\")\n",
          "    for f in files:\n",
          "        print(f\"    {f.getPath().getName()}\")\n",
          "except Exception as e:\n",
          "    print(f\"  FAILED: {e}\")\n",
          "\n",
          "# 3. Write to a test path\n",
          "print(\"\\n[3] Write to new table DiagTest...\")\n",
          "target = f\"{bronze_path}/Tables/DiagTest\"\n",
          "try:\n",
          "    t0 = __import__('time').time()\n",
          "    df.write.mode(\"overwrite\").format(\"delta\").save(target)\n",
          "    t1 = __import__('time').time()\n",
          "    print(f\"  Write completed in {t1-t0:.2f}s\")\n",
          "except Exception as e:\n",
          "    print(f\"  WRITE FAILED: {e}\")\n",
          "    import traceback\n",
          "    traceback.print_exc()\n",
          "\n",
          "# 4. Check if the path was created\n",
          "print(\"\\n[4] Check if DiagTest path exists...\")\n",
          "try:\n",
          "    diag_path = spark._jvm.org.apache.hadoop.fs.Path(target)\n",
          "    fs = diag_path.getFileSystem(spark._jsc.hadoopConfiguration())\n",
          "    exists = fs.exists(diag_path)\n",
          "    print(f\"  Path exists: {exists}\")\n",
          "    if exists:\n",
          "        status = fs.listStatus(diag_path)\n",
          "        print(f\"  Items: {len(status)}\")\n",
          "        for f in status:\n",
          "            print(f\"    {f.getPath().getName()}\")\n",
          "        \n",
          "        # Check _delta_log\n",
          "        delta_log_path = spark._jvm.org.apache.hadoop.fs.Path(f\"{target}/_delta_log\")\n",
          "        if fs.exists(delta_log_path):\n",
          "            dl_files = fs.listStatus(delta_log_path)\n",
          "            print(f\"  _delta_log items: {len(dl_files)}\")\n",
          "            for f in dl_files:\n",
          "                print(f\"    {f.getPath().getName()}\")\n",
          "except Exception as e:\n",
          "    print(f\"  CHECK FAILED: {e}\")\n",
          "    import traceback\n",
          "    traceback.print_exc()\n",
          "\n",
          "# 5. Try reading it back with Spark\n",
          "print(\"\\n[5] Try reading DiagTest with Spark...\")\n",
          "try:\n",
          "    v = spark.read.format(\"delta\").load(target)\n",
          "    print(f\"  Read OK: {v.count()} rows\")\n",
          "    v.show()\n",
          "except Exception as e:\n",
          "    print(f\"  READ FAILED: {e}\")\n",
          "\n",
          "# 6. Try using managed table (Spark SQL)\n",
          "print(\"\\n[6] Try using Spark SQL managed table...\")\n",
          "try:\n",
          "    spark.sql(\"CREATE OR REPLACE TABLE DiagTestManaged USING DELTA AS SELECT * FROM df\")\n",
          "    v = spark.sql(\"SELECT * FROM DiagTestManaged\")\n",
          "    print(f\"  Managed table OK: {v.count()} rows\")\n",
          "    v.show()\n",
          "except Exception as e:\n",
          "    print(f\"  MANAGED TABLE FAILED: {e}\")\n",
          "\n",
          "print(\"\\n\" + \"=\"*60)\n",
          "print(\"DIAGNOSTIC COMPLETE\")\n",
          "print(\"=\"*60)\n",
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
    displayName: "etl_diag_write",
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
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_diag_write");
  if (nb) {
    writeFileSync(join(ROOT, ".diag-write-nb-id.txt"), nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(e => console.error(e));
