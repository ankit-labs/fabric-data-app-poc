import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Silver to Gold - New OMOP tables (DrugExposure, DeviceExposure, Specimen, ImmunizationProc)\n",
      "from pyspark.sql.functions import *\n",
      "import time\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "s_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "g_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "def read_tbl(n): return spark.read.format(\"delta\").load(abfss + s_id + \"/Tables/\" + n)\n",
      "def write_tbl(n, df): df.write.mode(\"overwrite\").format(\"delta\").save(abfss + g_id + \"/Tables/\" + n)\n",
      "\n",
      "print(\"Reading Silver tables...\")\n",
      "mr = read_tbl(\"MedicationRequest\")\n",
      "ma = read_tbl(\"MedicationAdministration\")\n",
      "device = read_tbl(\"Device\")\n",
      "spec = read_tbl(\"Specimen\")\n",
      "immun = read_tbl(\"Immunization\")\n",
      "print(\"Read all\")\n",
      "\n",
      "t0 = time.time()\n",
      "\n",
      "# 1. Drug Exposure from MedicationRequest\n",
      "drug = mr.select(\n",
      "  monotonically_increasing_id().alias(\"drug_exposure_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"drug_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"drug_exposure_start_datetime\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"drug_exposure_end_datetime\"),\n",
      "  lit(0).alias(\"drug_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"drug_source_value\"),\n",
      "  col(\"id\").alias(\"drug_source_concept_id\"),\n",
      "  col(\"id\").alias(\"drug_exposure_source_value\"),\n",
      "  lit(\"MedicationRequest\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "write_tbl(\"OMOP_DrugExposure\", drug)\n",
      "print(\"OMOP_DrugExposure (MR): \" + str(spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_DrugExposure\").count()) + \" rows\")\n",
      "\n",
      "# 2. Append MedicationAdministration to DrugExposure (read back, union, overwrite)\n",
      "drug2 = ma.select(\n",
      "  monotonically_increasing_id().alias(\"drug_exposure_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"drug_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"drug_exposure_start_datetime\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"drug_exposure_end_datetime\"),\n",
      "  lit(0).alias(\"drug_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"drug_source_value\"),\n",
      "  col(\"id\").alias(\"drug_source_concept_id\"),\n",
      "  col(\"id\").alias(\"drug_exposure_source_value\"),\n",
      "  lit(\"MedicationAdministration\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "existing = spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_DrugExposure\")\n",
      "combined = existing.unionByName(drug2, allowMissingColumns=True)\n",
      "write_tbl(\"OMOP_DrugExposure\", combined)\n",
      "print(\"OMOP_DrugExposure (combined): \" + str(spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_DrugExposure\").count()) + \" rows\")\n",
      "\n",
      "# 3. Device Exposure\n",
      "dev = device.select(\n",
      "  monotonically_increasing_id().alias(\"device_exposure_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"device_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"device_exposure_start_datetime\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"device_exposure_end_datetime\"),\n",
      "  lit(0).alias(\"device_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"device_source_value\"),\n",
      "  col(\"id\").alias(\"device_source_concept_id\"),\n",
      "  lit(\"Device\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "write_tbl(\"OMOP_DeviceExposure\", dev)\n",
      "print(\"OMOP_DeviceExposure: \" + str(spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_DeviceExposure\").count()) + \" rows\")\n",
      "\n",
      "# 4. Specimen\n",
      "sp = spec.select(\n",
      "  monotonically_increasing_id().alias(\"specimen_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"specimen_concept_id\"),\n",
      "  lit(0).alias(\"specimen_type_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"specimen_datetime\"),\n",
      "  col(\"id\").alias(\"specimen_source_id\"),\n",
      "  lit(\"Specimen\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "write_tbl(\"OMOP_Specimen\", sp)\n",
      "print(\"OMOP_Specimen: \" + str(spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_Specimen\").count()) + \" rows\")\n",
      "\n",
      "# 5. Immunization as Procedure\n",
      "imm = immun.select(\n",
      "  monotonically_increasing_id().alias(\"procedure_occurrence_id\"),\n",
      "  lit(0).alias(\"person_id\"),\n",
      "  lit(0).alias(\"procedure_concept_id\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"procedure_datetime\"),\n",
      "  lit(0).alias(\"procedure_type_concept_id\"),\n",
      "  col(\"code_string\").alias(\"procedure_source_value\"),\n",
      "  lit(\"Immunization\").alias(\"SourceTable\"),\n",
      "  col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      ")\n",
      "write_tbl(\"OMOP_ImmunizationProcedure\", imm)\n",
      "print(\"OMOP_ImmunizationProcedure: \" + str(spark.read.format(\"delta\").load(abfss + g_id + \"/Tables/OMOP_ImmunizationProcedure\").count()) + \" rows\")\n",
      "\n",
      "print(\"\\nTime: \" + str(time.time() - t0) + \"s\")\n",
      "print(\"DONE ALL!\")\n",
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
  const old = items1.find((n) => n.displayName === "etl_gold_new_tables");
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
    req.write(JSON.stringify({ displayName: "etl_gold_new_tables", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items2 = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items2.find((n) => n.displayName === "etl_gold_new_tables");
  if (nb2) {
    writeFileSync(".gold-new-tables-nb-id.txt", nb2.id);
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
