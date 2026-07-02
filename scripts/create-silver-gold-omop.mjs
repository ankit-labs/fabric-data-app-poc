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
  const cells = [{
    cell_type: "code",
    source: [
      "# Silver to Gold OMOP transformation\n",
      "from pyspark.sql.functions import *\n",
      "from pyspark.sql.types import *\n",
      "import time\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "gold_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
      "gp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{gold_id}\"\n",
      "\n",
      "def read_tbl(name): return spark.read.format(\"delta\").load(f\"{sp}/Tables/{name}\")\n",
      "def write_gold(name, df): df.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(f\"{gp}/Tables/{name}\")\n",
      "\n",
      "print(\"Reading Silver tables...\")\n",
      "patients = read_tbl(\"Patient\")\n",
      "conditions = read_tbl(\"Condition\")\n",
      "encounters = read_tbl(\"Encounter\")\n",
      "procedures = read_tbl(\"Procedure\")\n",
      "diag_reports = read_tbl(\"DiagnosticReport\")\n",
      "\n",
      "print(f\"Patient: {patients.count()}, Condition: {conditions.count()}, Encounter: {encounters.count()}, Procedure: {procedures.count()}, DiagReport: {diag_reports.count()}\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# person table from Patient\n",
      "# All in one cell to avoid cross-cell import issues\n",
      "print(\"\\n=== person ===\")\n",
      "t0 = time.time()\n",
      "\n",
      "person_df = patients.select(\n",
      "    monotonically_increasing_id().alias(\"person_id\"),\n",
      "    when(col(\"gender\") == \"male\", 8507).when(col(\"gender\") == \"female\", 8532).otherwise(0).alias(\"gender_concept_id\"),\n",
      "    substring(col(\"birthDateOrig\"), 1, 4).cast(\"int\").alias(\"year_of_birth\"),\n",
      "    substring(col(\"birthDateOrig\"), 6, 2).cast(\"int\").alias(\"month_of_birth\"),\n",
      "    substring(col(\"birthDateOrig\"), 9, 2).cast(\"int\").alias(\"day_of_birth\"),\n",
      "    to_timestamp(col(\"birthDateOrig\"), \"yyyy-MM-dd\").alias(\"birth_datetime\"),\n",
      "    lit(0).alias(\"race_concept_id\"),\n",
      "    lit(0).alias(\"ethnicity_concept_id\"),\n",
      "    col(\"id\").alias(\"person_source_value\"),\n",
      "    col(\"gender\").alias(\"gender_source_value\"),\n",
      "    lit(0).alias(\"gender_source_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"race_source_value\"),\n",
      "    lit(0).alias(\"race_source_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"ethnicity_source_value\"),\n",
      "    lit(0).alias(\"ethnicity_source_concept_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"location_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"provider_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"care_site_id\"),\n",
      "    lit(\"Patient\").alias(\"SourceTable\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      "    col(\"id\").alias(\"msftSourceRecordId\"),\n",
      "    lit(\"Patient\").alias(\"msftSourceTableName\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"msftModifiedDatetime\"),\n",
      ")\n",
      "\n",
      "person_df.createOrReplaceTempView(\"person\")\n",
      "write_gold(\"person\", person_df)\n",
      "vc = spark.read.format(\"delta\").load(f\"{gp}/Tables/person\").count()\n",
      "print(f\"  person: {vc} rows ({time.time()-t0:.1f}s)\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# visit_occurrence from Encounter\n",
      "print(\"\\n=== visit_occurrence ===\")\n",
      "t0 = time.time()\n",
      "\n",
      "visit_df = encounters.select(\n",
      "    monotonically_increasing_id().alias(\"visit_occurrence_id\"),\n",
      "    lit(0).alias(\"person_id\"),\n",
      "    lit(0).alias(\"visit_concept_id\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"visit_start_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"visit_start_datetime\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"visit_end_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"visit_end_datetime\"),\n",
      "    lit(0).alias(\"visit_type_concept_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"provider_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"care_site_id\"),\n",
      "    col(\"id\").alias(\"visit_source_value\"),\n",
      "    lit(0).alias(\"visit_source_concept_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"preceding_visit_occurrence_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"admitted_from_source_value\"),\n",
      "    lit(0).alias(\"admitted_from_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"discharged_to_source_value\"),\n",
      "    lit(0).alias(\"discharged_to_concept_id\"),\n",
      "    lit(\"Encounter\").alias(\"SourceTable\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      "    col(\"id\").alias(\"msftSourceRecordId\"),\n",
      "    lit(\"Encounter\").alias(\"msftSourceTableName\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"msftModifiedDatetime\"),\n",
      ")\n",
      "\n",
      "write_gold(\"visit_occurrence\", visit_df)\n",
      "vc = spark.read.format(\"delta\").load(f\"{gp}/Tables/visit_occurrence\").count()\n",
      "print(f\"  visit_occurrence: {vc} rows ({time.time()-t0:.1f}s)\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# condition_occurrence from Condition\n",
      "print(\"\\n=== condition_occurrence ===\")\n",
      "t0 = time.time()\n",
      "\n",
      "cond_df = conditions.select(\n",
      "    monotonically_increasing_id().alias(\"condition_occurrence_id\"),\n",
      "    lit(0).alias(\"person_id\"),\n",
      "    lit(0).alias(\"condition_concept_id\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"condition_start_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"condition_start_datetime\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"condition_end_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"condition_end_datetime\"),\n",
      "    lit(0).alias(\"condition_type_concept_id\"),\n",
      "    lit(0).alias(\"condition_status_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"stop_reason\"),\n",
      "    lit(None).cast(\"long\").alias(\"provider_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_occurrence_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_detail_id\"),\n",
      "    col(\"code_string\").alias(\"condition_source_value\"),\n",
      "    lit(0).alias(\"condition_source_concept_id\"),\n",
      "    col(\"code_string\").alias(\"condition_status_source_value\"),\n",
      "    lit(\"Condition\").alias(\"SourceTable\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      "    col(\"id\").alias(\"msftSourceRecordId\"),\n",
      "    lit(\"Condition\").alias(\"msftSourceTableName\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"msftModifiedDatetime\"),\n",
      ")\n",
      "\n",
      "write_gold(\"condition_occurrence\", cond_df)\n",
      "vc = spark.read.format(\"delta\").load(f\"{gp}/Tables/condition_occurrence\").count()\n",
      "print(f\"  condition_occurrence: {vc} rows ({time.time()-t0:.1f}s)\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# procedure_occurrence from Procedure\n",
      "print(\"\\n=== procedure_occurrence ===\")\n",
      "t0 = time.time()\n",
      "\n",
      "proc_df = procedures.select(\n",
      "    monotonically_increasing_id().alias(\"procedure_occurrence_id\"),\n",
      "    lit(0).alias(\"person_id\"),\n",
      "    lit(0).alias(\"procedure_concept_id\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"procedure_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"procedure_datetime\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"procedure_end_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"procedure_end_datetime\"),\n",
      "    lit(0).alias(\"procedure_type_concept_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"modifier_concept_id\"),\n",
      "    lit(1).alias(\"quantity\"),\n",
      "    lit(None).cast(\"long\").alias(\"provider_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_occurrence_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_detail_id\"),\n",
      "    col(\"code_string\").alias(\"procedure_source_value\"),\n",
      "    lit(0).alias(\"procedure_source_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"modifier_source_value\"),\n",
      "    lit(\"Procedure\").alias(\"SourceTable\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      "    col(\"id\").alias(\"msftSourceRecordId\"),\n",
      "    lit(\"Procedure\").alias(\"msftSourceTableName\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"msftModifiedDatetime\"),\n",
      ")\n",
      "\n",
      "write_gold(\"procedure_occurrence\", proc_df)\n",
      "vc = spark.read.format(\"delta\").load(f\"{gp}/Tables/procedure_occurrence\").count()\n",
      "print(f\"  procedure_occurrence: {vc} rows ({time.time()-t0:.1f}s)\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# measurement from DiagnosticReport\n",
      "print(\"\\n=== measurement ===\")\n",
      "t0 = time.time()\n",
      "\n",
      "meas_df = diag_reports.select(\n",
      "    monotonically_increasing_id().alias(\"measurement_id\"),\n",
      "    lit(0).alias(\"person_id\"),\n",
      "    lit(0).alias(\"measurement_concept_id\"),\n",
      "    to_date(col(\"msftModifiedDatetime\")).alias(\"measurement_date\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"measurement_datetime\"),\n",
      "    lit(None).cast(\"string\").alias(\"measurement_time\"),\n",
      "    lit(0).alias(\"measurement_type_concept_id\"),\n",
      "    lit(0).alias(\"operator_concept_id\"),\n",
      "    lit(None).cast(\"decimal\").alias(\"value_as_number\"),\n",
      "    lit(0).alias(\"value_as_concept_id\"),\n",
      "    lit(0).alias(\"unit_concept_id\"),\n",
      "    lit(None).cast(\"decimal\").alias(\"range_low\"),\n",
      "    lit(None).cast(\"decimal\").alias(\"range_high\"),\n",
      "    lit(None).cast(\"long\").alias(\"provider_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_occurrence_id\"),\n",
      "    lit(None).cast(\"long\").alias(\"visit_detail_id\"),\n",
      "    col(\"code_string\").alias(\"measurement_source_value\"),\n",
      "    lit(0).alias(\"measurement_source_concept_id\"),\n",
      "    lit(None).cast(\"string\").alias(\"unit_source_value\"),\n",
      "    lit(None).cast(\"string\").alias(\"value_source_value\"),\n",
      "    lit(\"DiagnosticReport\").alias(\"SourceTable\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"SourceModifiedOn\"),\n",
      "    col(\"id\").alias(\"msftSourceRecordId\"),\n",
      "    lit(\"DiagnosticReport\").alias(\"msftSourceTableName\"),\n",
      "    col(\"msftModifiedDatetime\").alias(\"msftModifiedDatetime\"),\n",
      ")\n",
      "\n",
      "write_gold(\"measurement\", meas_df)\n",
      "vc = spark.read.format(\"delta\").load(f\"{gp}/Tables/measurement\").count()\n",
      "print(f\"  measurement: {vc} rows ({time.time()-t0:.1f}s)\")\n",
    ],
  }, {
    cell_type: "code",
    source: [
      "# Summary\n",
      "print(\"\\n\" + \"=\"*40)\n",
      "print(\"Gold OMOP Summary\")\n",
      "print(\"=\"*40)\n",
      "for tbl in [\"person\", \"visit_occurrence\", \"condition_occurrence\", \"procedure_occurrence\", \"measurement\", \"observation\", \"drug_exposure\", \"death\"]:\n",
      "    try:\n",
      "        c = spark.read.format(\"delta\").load(f\"{gp}/Tables/{tbl}\").count()\n",
      "        print(f\"  {tbl}: {c} rows\")\n",
      "    except Exception as e:\n",
      "        print(f\"  {tbl}: ERROR: {str(e)[:60]}\")\n",
    ],
  }];

  const notebookContent = {
    cells,
    metadata: { kernelspec: { display_name: "PySpark", language: "python", name: "pyspark" }, language_info: { name: "python", version: "3.10" } },
    nbformat: 4, nbformat_minor: 5
  };

  const payload = Buffer.from(JSON.stringify(notebookContent), "utf-8").toString("base64");
  const body = { displayName: "etl_silver_to_gold_v2", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } };

  console.log("Creating silver→gold notebook...");
  const r = await api("POST", "notebooks", body);
  console.log(`Create: ${r.status}`);
  await new Promise(r => setTimeout(r, 3000));

  const items = await api("GET", "items?type=Notebook");
  const nb = (items.data?.value || []).find(n => n.displayName === "etl_silver_to_gold_v2");
  if (nb) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.silver-gold-v2-nb-id.txt", nb.id);
    const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
    console.log(`Trigger: ${t.status}`);
  }
}

main().catch(console.error);
