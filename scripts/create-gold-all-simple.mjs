import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Silver to Gold OMOP - all in one cell\n",
      "from pyspark.sql.functions import *\n",
      "import time\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "s_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "g_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "def read_tbl(n): return spark.read.format(\"delta\").load(abfss + s_id + \"/Tables/\" + n)\n",
      "def write_tbl(n, df): df.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(abfss + g_id + \"/Tables/\" + n)\n",
      "\n",
      "print(\"Reading Silver tables...\")\n",
      "pts = read_tbl(\"Patient\")\n",
      "conds = read_tbl(\"Condition\")\n",
      "encs = read_tbl(\"Encounter\")\n",
      "procs = read_tbl(\"Procedure\")\n",
      "drs = read_tbl(\"DiagnosticReport\")\n",
      "print(\"Read all tables\")\n",
      "\n",
      "t0 = time.time()\n",
      "\n",
      "# Person\n",
      "person = pts.select(\n",
      "  monotonically_increasing_id().alias(\"person_id\"),\n",
      "  lit(0).alias(\"gender_concept_id\"),\n",
      "  lit(0).alias(\"year_of_birth\"),\n",
      "  col(\"id\").alias(\"person_source_value\"),\n",
      "  col(\"gender\").alias(\"gender_source_value\"),\n",
      "  lit(\"Patient\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "write_tbl(\"person\", person)\n",
      "vc = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/person\").count()\n",
      "print(\"person: \" + str(vc) + \" rows\")\n",
      "\n",
      "# Visit occurrence\n",
      "visit = encs.select(\n",
      "  monotonically_increasing_id().alias(\"visit_occurrence_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"visit_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"visit_start_datetime\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"visit_end_datetime\"),\n",
      "  lit(0).alias(\"visit_type_concept_id\"),\n",
      "  col(\"id\").alias(\"visit_source_value\"),\n",
      "  lit(\"Encounter\").alias(\"SourceTable\"),\n",
      ")\n",
      "write_tbl(\"visit_occurrence\", visit)\n",
      "vc = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/visit_occurrence\").count()\n",
      "print(\"visit_occurrence: \" + str(vc) + \" rows\")\n",
      "\n",
      "# Condition occurrence\n",
      "cond = conds.select(\n",
      "  monotonically_increasing_id().alias(\"condition_occurrence_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"condition_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"condition_start_datetime\"),\n",
      "  lit(0).alias(\"condition_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"condition_source_value\"),\n",
      "  lit(\"Condition\").alias(\"SourceTable\"),\n",
      ")\n",
      "write_tbl(\"condition_occurrence\", cond)\n",
      "vc = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/condition_occurrence\").count()\n",
      "print(\"condition_occurrence: \" + str(vc) + \" rows\")\n",
      "\n",
      "# Procedure occurrence\n",
      "proc = procs.select(\n",
      "  monotonically_increasing_id().alias(\"procedure_occurrence_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"procedure_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"procedure_datetime\"),\n",
      "  lit(0).alias(\"procedure_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"procedure_source_value\"),\n",
      "  lit(1).alias(\"quantity\"),\n",
      "  lit(\"Procedure\").alias(\"SourceTable\"),\n",
      ")\n",
      "write_tbl(\"procedure_occurrence\", proc)\n",
      "vc = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/procedure_occurrence\").count()\n",
      "print(\"procedure_occurrence: \" + str(vc) + \" rows\")\n",
      "\n",
      "# Measurement\n",
      "meas = drs.select(\n",
      "  monotonically_increasing_id().alias(\"measurement_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"measurement_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"measurement_datetime\"),\n",
      "  lit(0).alias(\"measurement_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"measurement_source_value\"),\n",
      "  lit(\"DiagnosticReport\").alias(\"SourceTable\"),\n",
      ")\n",
      "write_tbl(\"measurement\", meas)\n",
      "vc = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/measurement\").count()\n",
      "print(\"measurement: \" + str(vc) + \" rows\")\n",
      "\n",
      "print(\"\\nTotal time: \" + str(time.time() - t0) + \"s\")\n",
      "print(\"DONE!\")\n",
    ],
  }];

  const nb = {
    cells,
    metadata: { kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" }, language_info: { name: "python", version: "3.10" } },
    nbformat: 4, nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(nb), "utf-8").toString("base64");

  const r = await new Promise((resolve) => {
    const req = https.request({ hostname: "api.fabric.microsoft.com", path: "/v1/workspaces/" + wsId + "/notebooks", method: "POST", headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve({ status: res.statusCode, data: d ? JSON.parse(d) : null }));
    });
    req.write(JSON.stringify({ displayName: "etl_gold_all_simple", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items.find((n) => n.displayName === "etl_gold_all_simple");
  if (nb2) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.gold-all-nb-id.txt", nb2.id);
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
