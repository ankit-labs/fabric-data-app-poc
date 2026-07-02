import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Discover all Bronze resource types, check cols for MedicationRequest and Observation\n",
      "from pyspark.sql.functions import *\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "b_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
      "s_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "g_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "bronze = spark.read.format(\"delta\").load(abfss + b_id + \"/Tables/ClinicalFhir\")\n",
      "\n",
      "# Get distinct resource types and counts\n",
      "print(\"=== Bronze resource types ===\")\n",
      "bronze.groupBy(\"resourceType\").count().orderBy(\"count\", ascending=False).show(50, False)\n",
      "\n",
      "# Check which ones have NOT been loaded to Silver\n",
      "silver_rts = [\"Patient\", \"Condition\", \"Encounter\", \"Procedure\", \"DiagnosticReport\", \"AllergyIntolerance\"]\n",
      "all_rts = [r.resourceType for r in bronze.select(\"resourceType\").distinct().collect()]\n",
      "missing = [rt for rt in all_rts if rt not in silver_rts]\n",
      "print(\"\\n=== Not yet in Silver (need mapping) ===\")\n",
      "for rt in missing:\n",
      "    cnt = bronze.filter(col(\"resourceType\") == rt).count()\n",
      "    print(\"  \" + rt + \": \" + str(cnt) + \" rows\")\n",
      "    # Show first row columns for schema\n",
      "    sample = bronze.filter(col(\"resourceType\") == rt).limit(1).collect()\n",
      "    if sample:\n",
      "        d = sample[0].asDict()\n",
      "        keys = [k for k in d.keys() if k != \"resourceType\"]\n",
      "        print(\"    cols: \" + str(keys[:20]))\n",
      "\n",
      "# Also check specific Silver tables for MedicationRequest and Observation existence\n",
      "print(\"\\n=== Check if Silver has MedicationRequest/Observation ===\")\n",
      "for tname in [\"MedicationRequest\", \"Observation\", \"Immunization\", \"Claim\", \"CarePlan\"]:\n",
      "    try:\n",
      "        df = spark.read.format(\"delta\").load(abfss + s_id + \"/Tables/\" + tname)\n",
      "        print(tname + \": \" + str(df.count()) + \" rows, cols: \" + str(len(df.columns)))\n",
      "    except:\n",
      "        print(tname + \": NOT IN SILVER\")\n",
      "\n",
      "print(\"\\n=== All Bronze resource types ===\")\n",
      "for rt in all_rts:\n",
      "    cnt = bronze.filter(col(\"resourceType\") == rt).count()\n",
      "    print(rt + \": \" + str(cnt))\n",
      "\n",
      "print(\"\\nDONE\")\n",
    ],
  }];

  const nb = {
    cells,
    metadata: { kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" }, language_info: { name: "python", version: "3.10" } },
    nbformat: 4, nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(nb), "utf-8").toString("base64");

  // Delete old
  const items1 = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const old = items1.find((n) => n.displayName === "etl_discover_all_resources");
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
    req.write(JSON.stringify({ displayName: "etl_discover_all_resources", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items2 = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items2.find((n) => n.displayName === "etl_discover_all_resources");
  if (nb2) {
    writeFileSync(".discover-all-nb-id.txt", nb2.id);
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
