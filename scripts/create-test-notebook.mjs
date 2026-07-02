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
        source: ["print(\"Hello from API-triggered notebook!\")\n"],
        metadata: {}
      },
      {
        cell_type: "code",
        source: ["# Check Spark\n", "import pyspark\n", "print(f\"PySpark version: {pyspark.__version__}\")\n"],
        metadata: {}
      },
      {
        cell_type: "code",
        source: [
          "# Try reading from Lakehouse via ABFS\n",
          "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
          "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
          "path = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}/Tables/brands\"\n",
          "try:\n",
          "    df = spark.read.format(\"delta\").load(path)\n",
          "    print(f\"Read {df.count()} rows from brands\")\n",
          "except Exception as e:\n",
          "    print(f\"FAILED: {e}\")\n",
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
    displayName: "etl_test_hello",
    definition: {
      format: "ipynb",
      parts: [{
        path: "notebook-content.ipynb",
        payload: payload,
        payloadType: "InlineBase64"
      }]
    }
  };

  console.log("Creating test notebook...");
  const r = await api("POST", "notebooks", body);
  console.log(`Status: ${r.status}`);

  // Wait a moment and list notebooks to get ID
  await new Promise(r => setTimeout(r, 2000));
  
  console.log("\nListing notebooks to find the new one...");
  const items = await api("GET", "items?type=Notebook");
  if (items.ok && items.data?.value) {
    const newNB = items.data.value.find(n => n.displayName === "etl_test_hello");
    if (newNB) {
      console.log(`Found: ${newNB.id}`);
      
      // Trigger it
      console.log("\nTriggering notebook...");
      const trigger = await api("POST", `notebooks/${newNB.id}/jobs/instances?jobType=RunNotebook`, {});
      console.log(`Trigger status: ${trigger.status}`);
      console.log(`Location: ${trigger.data?.location || "none"}`);
      
      // Save the ID for later checking
      writeFileSync(join(ROOT, ".test-nb-id.txt"), newNB.id);
    } else {
      console.log("Notebook not found yet");
      console.log(JSON.stringify(items.data.value.map(n => n.displayName)));
    }
  }
}

main().catch(e => console.error(e));
