import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "from pyspark.sql.functions import *\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "s_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "g_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "def read_tbl(n): return spark.read.format(\"delta\").load(abfss + s_id + \"/Tables/\" + n)\n",
      "\n",
      "tables = [\"MedicationRequest\", \"MedicationAdministration\", \"Device\", \"Immunization\", \"CarePlan\", \"Claim\", \"Specimen\"]\n",
      "for tname in tables:\n",
      "    try:\n",
      "        df = read_tbl(tname)\n",
      "        col_str = \", \".join(df.columns[:15])\n",
      "        extra = \"...\" if len(df.columns) > 15 else \"\"\n",
      "        print(tname + \" (\" + str(df.count()) + \" rows, \" + str(len(df.columns)) + \" cols): \" + col_str + extra)\n",
      "    except Exception as e:\n",
      "        print(tname + \": ERROR - \" + str(e)[:100])\n",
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
  const old = items1.find((n) => n.displayName === "etl_check_schemas");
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
    req.write(JSON.stringify({ displayName: "etl_check_schemas", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 2000));
}

main().catch(console.error);
