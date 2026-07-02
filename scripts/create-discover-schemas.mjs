import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Discover schemas of new Silver tables\n",
      "from pyspark.sql.functions import *\n",
      "from pyspark.sql import Row\n",
      "import json\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "s_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "g_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "tables = [\"MedicationRequest\", \"MedicationAdministration\", \"Device\", \"Specimen\", \"Immunization\", \"CarePlan\", \"Claim\"]\n",
      "\n",
      "all_results = []\n",
      "for tname in tables:\n",
      "    try:\n",
      "        df = spark.read.format(\"delta\").load(abfss + s_id + \"/Tables/\" + tname)\n",
      "        cnt = df.count()\n",
      "        cols = df.columns\n",
      "        row = df.limit(1).collect()\n",
      "        sample = {}\n",
      "        if row:\n",
      "            d = row[0].asDict()\n",
      "            sample = {k: str(v)[:80] for k, v in d.items() if v is not None}\n",
      "        all_results.append({\"table\": tname, \"count\": cnt, \"columns\": cols, \"sample\": sample})\n",
      "        print(tname + \": \" + str(cnt) + \" rows, cols=\" + str(cols[:30]))\n",
      "    except Exception as e:\n",
      "        print(tname + \": ERROR \" + str(e)[:100])\n",
      "        all_results.append({\"table\": tname, \"error\": str(e)[:200]})\n",
      "\n",
      "# Write results as CSV in Gold Files\n",
      "import time\n",
      "ts = str(int(time.time()))\n",
      "csv_rows = []\n",
      "for r in all_results:\n",
      "    tname = r[\"table\"]\n",
      "    cnt = r.get(\"count\", r.get(\"error\", \"?\"))\n",
      "    cols = \";\".join(r.get(\"columns\", []))\n",
      "    samp = r.get(\"sample\", {})\n",
      "    samp_str = \" | \".join([k + \"=\" + str(v)[:60] for k, v in list(samp.items())[:8]])\n",
      "    csv_rows.append(\",\".join([str(tname), str(cnt), cols, samp_str]))\n",
      "\n",
      "csv_df = spark.createDataFrame([(r[0], r[1], r[2], r[3]) for r in [row.split(\",\", 3) for row in csv_rows]], [\"table\", \"count\", \"columns\", \"sample\"])\n",
      "csv_df.coalesce(1).write.mode(\"overwrite\").option(\"header\", \"true\").csv(abfss + g_id + \"/Files/schema_discovery_csv\")\n",
      "print(\"Schema CSV written\")\n",
      "print(\"DONE\")\n",
    ],
  }];

  const nb = {
    cells,
    metadata: { kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" }, language_info: { name: "python", version: "3.10" } },
    nbformat: 4, nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(nb), "utf-8").toString("base64");

  const items1 = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const old = items1.find((n) => n.displayName === "etl_discover_schemas");
  if (old) {
    await new Promise((resolve) => {
      const req = https.request({ hostname: "api.fabric.microsoft.com", path: "/v1/workspaces/" + wsId + "/notebooks/" + old.id, method: "DELETE", headers: { Authorization: "Bearer " + t.fabric } }, (res) => { resolve(res.statusCode); });
      req.end();
    });
  }
  await new Promise((r) => setTimeout(r, 3000));

  const r = await new Promise((resolve) => {
    const req = https.request({ hostname: "api.fabric.microsoft.com", path: "/v1/workspaces/" + wsId + "/notebooks", method: "POST", headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve({ status: res.statusCode, data: d ? JSON.parse(d) : null }));
    });
    req.write(JSON.stringify({ displayName: "etl_discover_schemas", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items2 = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items2.find((n) => n.displayName === "etl_discover_schemas");
  if (nb2) {
    writeFileSync(".ds-nb-id.txt", nb2.id);
    const t2 = await new Promise((resolve) => {
      const req = https.request({ hostname: "api.fabric.microsoft.com", path: "/v1/workspaces/" + wsId + "/notebooks/" + nb2.id + "/jobs/instances?jobType=RunNotebook", method: "POST", headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" } }, (res) => {
        let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(res.statusCode));
      });
      req.write("{}"); req.end();
    });
    console.log("Trigger: " + t2);
  }
}

main().catch(console.error);
