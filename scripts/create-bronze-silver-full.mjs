import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function api(method, path, body, timeout) {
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
    r.setTimeout(timeout || 60000, () => { r.destroy(); resolve({ error: "timeout" }); });
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  const cells = [
    {
      cell_type: "code",
      source: [
        "# Bronze to Silver transformation\n",
        "from pyspark.sql.functions import *\n",
        "import time\n",
        "\n",
        "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
        "bronze_id = \"3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0\"\n",
        "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
        "bp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{bronze_id}\"\n",
        "sp = f\"abfss://{ws_id}@onelake.dfs.fabric.microsoft.com/{silver_id}\"\n",
        "\n",
        "print(\"Reading ClinicalFhir...\")\n",
        "cf = spark.read.format(\"delta\").load(f\"{bp}/Tables/ClinicalFhir\")\n",
        "print(f\"Total: {cf.count()} records\")\n",
        "cf.createOrReplaceTempView(\"cf\")\n",
        "\n",
        "# Helper functions\n",
        "def j(path): return f\"get_json_object(fhirContent, '{path}')\"\n",
        "def s(name, path): return f\"CAST({j(path)} AS string) AS {name}\"\n",
        "def t(name, path): return f\"CASE WHEN {j(path)} IS NOT NULL AND {j(path)} != '' THEN CAST({j(path)} AS timestamp) ELSE NULL END AS {name}\"\n",
        "def common(): return [\n",
        "    f\"CAST(lastUpdated AS timestamp) AS msftModifiedDatetime\",\n",
        "    f\"id\", f\"resourceType\",\n",
        "    f\"CAST(sourceSystem AS string) AS msftSourceSystem\",\n",
        "    f\"CAST(filePath AS string) AS msftFilePath\",\n",
        "    f\"fhirContent AS resourceContent\",\n",
        "    f\"CAST(lastUpdated AS string) AS meta_lastUpdatedOrig\",\n",
        "    f\"lastUpdated AS meta_lastUpdated\",\n",
        "    f\"id AS idOrig\",\n",
        "    f\"CAST(current_timestamp() AS timestamp) AS msftCreatedDatetime\",\n",
        "]\n",
      ],
    },
    {
      cell_type: "code",
      source: [
        "# Patient\n",
        "print(\"Patient...\")\n",
        "d = spark.sql(f\"\"\"SELECT {','.join(common())},\n",
        "  {s('gender','$.gender')}, {s('birthDateOrig','$.birthDate')}, {t('birthDate','$.birthDate')},\n",
        "  {s('deceasedBoolean','$.deceasedBoolean')}, {t('deceasedDateTime','$.deceasedDateTime')},\n",
        "  {s('multipleBirthBoolean','$.multipleBirthInteger')}, {s('active','$.active')},\n",
        "  {j('$.name')} AS name_string, {j('$.address')} AS address_string,\n",
        "  {j('$.telecom')} AS telecom_string, {j('$.identifier')} AS identifier_string,\n",
        "  {j('$.maritalStatus')} AS maritalStatus_string, {j('$.contact')} AS contact_string,\n",
        "  {j('$.communication')} AS communication_string,\n",
        "  {j('$.generalPractitioner')} AS generalPractitioner_string,\n",
        "  {j('$.managingOrganization')} AS managingOrganization_string,\n",
        "  {j('$.link')} AS link_string, {j('$.extension')} AS extension, {j('$.meta')} AS meta_string\n",
        "FROM cf WHERE resourceType='Patient'\"\"\")\n",
        "d = d.fillna('', subset=[x for x in ['gender','birthDateOrig','deceasedBoolean','multipleBirthBoolean','active','name_string','address_string','telecom_string','identifier_string','maritalStatus_string','contact_string','communication_string','generalPractitioner_string','managingOrganization_string','link_string','extension','meta_string'] if x in [f.name for f in d.schema.fields if f.dataType == 'StringType']])\n",
        "d.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(f\"{sp}/Tables/Patient\")\n",
        "print(f\"  Patient: {spark.read.format('delta').load(f'{sp}/Tables/Patient').count()} rows\")\n",
      ],
    },
    {
      cell_type: "code",
      source: [
        "# Condition\n",
        "print(\"Condition...\")\n",
        "d = spark.sql(f\"\"\"SELECT {','.join(common())},\n",
        "  {s('clinicalStatus_string','$.clinicalStatus.coding[0].code')},\n",
        "  {s('verificationStatus_string','$.verificationStatus.coding[0].code')},\n",
        "  {s('code_string','$.code.coding[0].code')},\n",
        "  {s('subject_string','$.subject.reference')},\n",
        "  {s('encounter_string','$.encounter.reference')},\n",
        "  {s('severity_string','$.severity.coding[0].code')},\n",
        "  {t('onsetDateTime','$.onsetDateTime')}, {t('abatementDateTime','$.abatementDateTime')},\n",
        "  {t('recordedDate','$.recordedDate')},\n",
        "  {j('$.category')} AS category_string, {j('$.bodySite')} AS bodySite_string,\n",
        "  {j('$.stage')} AS stage_string, {j('$.evidence')} AS evidence_string, {j('$.note')} AS note_string\n",
        "FROM cf WHERE resourceType='Condition'\"\"\")\n",
        "d = d.fillna('', subset=[f.name for f in d.schema.fields if f.dataType == 'StringType' and f.nullable])\n",
        "d.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(f\"{sp}/Tables/Condition\")\n",
        "print(f\"  Condition: {spark.read.format('delta').load(f'{sp}/Tables/Condition').count()} rows\")\n",
      ],
    },
    {
      cell_type: "code",
      source: [
        "# Encounter\n",
        "print(\"Encounter...\")\n",
        "d = spark.sql(f\"\"\"SELECT {','.join(common())},\n",
        "  {s('status','$.status')}, {s('class_string','$.class.code')},\n",
        "  {s('subject_string','$.subject.reference')},\n",
        "  {j('$.type')} AS type_string, {j('$.serviceType')} AS serviceType_string,\n",
        "  {j('$.priority')} AS priority_string, {j('$.period')} AS period_string,\n",
        "  {j('$.participant')} AS participant_string, {j('$.location')} AS location_string,\n",
        "  {j('$.reasonCode')} AS reasonCode_string, {j('$.diagnosis')} AS diagnosis_string,\n",
        "  {j('$.hospitalization')} AS hospitalization_string\n",
        "FROM cf WHERE resourceType='Encounter'\"\"\")\n",
        "d = d.fillna('', subset=[f.name for f in d.schema.fields if f.dataType == 'StringType' and f.nullable])\n",
        "d.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(f\"{sp}/Tables/Encounter\")\n",
        "print(f\"  Encounter: {spark.read.format('delta').load(f'{sp}/Tables/Encounter').count()} rows\")\n",
      ],
    },
    {
      cell_type: "code",
      source: [
        "# AllergyIntolerance, Procedure, Observation, DiagnosticReport\n",
        "for rt, fields in [\n",
        "  ('AllergyIntolerance', [\n",
        "    (s('type','$.type')), (s('criticality','$.criticality')),\n",
        "    (s('clinicalStatus_string','$.clinicalStatus.coding[0].code')),\n",
        "    (s('verificationStatus_string','$.verificationStatus.coding[0].code')),\n",
        "    (s('code_string','$.code.coding[0].code')),\n",
        "    (s('patient_string','$.patient.reference')),\n",
        "    (s('encounter_string','$.encounter.reference')),\n",
        "    (j('$.category') + ' AS category_string'),\n",
        "    (j('$.reaction') + ' AS reaction_string'),\n",
        "    (j('$.note') + ' AS note_string'),\n",
        "    (t('onsetDateTime','$.onsetDateTime')),\n",
        "    (t('recordedDate','$.recordedDate')),\n",
        "    (t('lastOccurrence','$.lastOccurrence')),\n",
        "  ]),\n",
        "  ('Procedure', [\n",
        "    (s('status','$.status')), (s('code_string','$.code.coding[0].code')),\n",
        "    (s('subject_string','$.subject.reference')),\n",
        "    (s('encounter_string','$.encounter.reference')),\n",
        "    (j('$.category') + ' AS category_string'),\n",
        "    (j('$.performer') + ' AS performer_string'),\n",
        "    (j('$.location') + ' AS location_string'),\n",
        "    (j('$.reasonCode') + ' AS reasonCode_string'),\n",
        "    (j('$.outcome') + ' AS outcome_string'),\n",
        "    (j('$.note') + ' AS note_string'),\n",
        "    (t('performedDateTime','$.performedDateTime')),\n",
        "  ]),\n",
        "  ('Observation', [\n",
        "    (s('status','$.status')), (s('code_string','$.code.coding[0].code')),\n",
        "    (s('subject_string','$.subject.reference')),\n",
        "    (s('encounter_string','$.encounter.reference')),\n",
        "    (s('valueString','$.valueString')),\n",
        "    (j('$.valueQuantity') + ' AS valueQuantity_string'),\n",
        "    (j('$.valueCodeableConcept') + ' AS valueCodeableConcept_string'),\n",
        "    (j('$.interpretation') + ' AS interpretation_string'),\n",
        "    (j('$.referenceRange') + ' AS referenceRange_string'),\n",
        "    (j('$.category') + ' AS category_string'),\n",
        "    (j('$.component') + ' AS component_string'),\n",
        "    (t('effectiveDateTime','$.effectiveDateTime')),\n",
        "    (t('issued','$.issued')),\n",
        "  ]),\n",
        "  ('DiagnosticReport', [\n",
        "    (s('status','$.status')), (s('conclusion','$.conclusion')),\n",
        "    (s('code_string','$.code.coding[0].code')),\n",
        "    (s('subject_string','$.subject.reference')),\n",
        "    (s('encounter_string','$.encounter.reference')),\n",
        "    (j('$.category') + ' AS category_string'),\n",
        "    (j('$.result') + ' AS result_string'),\n",
        "    (j('$.conclusionCode') + ' AS conclusionCode_string'),\n",
        "    (j('$.performer') + ' AS performer_string'),\n",
        "    (t('effectiveDateTime','$.effectiveDateTime')),\n",
        "    (t('issued','$.issued')),\n",
        "  ]),\n",
        "]:\n",
        "  print(f\"{rt}...\")\n",
        "  sql = f\"SELECT {','.join(common() + fields)} FROM cf WHERE resourceType='{rt}'\"\n",
        "  d = spark.sql(sql)\n",
        "  d = d.fillna('', subset=[f.name for f in d.schema.fields if f.dataType == 'StringType' and f.nullable])\n",
        "  d.write.mode(\"overwrite\").format(\"delta\").option(\"mergeSchema\",\"true\").save(f\"{sp}/Tables/{rt}\")\n",
        "  print(f\"  {rt}: {spark.read.format('delta').load(f'{sp}/Tables/{rt}').count()} rows\")\n",
      ],
    },
    {
      cell_type: "code",
      source: [
        "# Summary\n",
        "print(\"\\n=== Silver Summary ===\")\n",
        "for rt in [\"Patient\", \"Condition\", \"Encounter\", \"AllergyIntolerance\", \"Procedure\", \"Observation\", \"DiagnosticReport\"]:\n",
        "  try:\n",
        "    c = spark.read.format(\"delta\").load(f\"{sp}/Tables/{rt}\").count()\n",
        "    print(f\"  Silver.{rt}: {c} rows\")\n",
        "  except Exception as e:\n",
        "    print(f\"  Silver.{rt}: ERROR: {str(e)[:80]}\")\n",
        "print(\"\\nNow silver->gold transformation\")\n",
      ],
    },
  ];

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
  const body = {
    displayName: "etl_bronze_to_silver_full",
    definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] }
  };

  console.log("Creating...");
  const r = await api("POST", "notebooks", body, 120000);
  console.log(`Create: ${r.status} ${r.ok ? 'OK' : ''}`);
  if (r.error) console.log(`Error: ${r.error}`);
  if (r.data) console.log(JSON.stringify(r.data).slice(0, 200));

  if (r.ok) {
    await new Promise(r => setTimeout(r, 5000));
    const items = await api("GET", "items?type=Notebook");
    const nb = (items.data?.value || []).find(n => n.displayName === "etl_bronze_to_silver_full");
    if (nb) {
      writeFileSync(join(ROOT, ".bronze-silver-full-nb-id.txt"), nb.id);
      console.log(`Notebook ID: ${nb.id}`);
      const t = await api("POST", `notebooks/${nb.id}/jobs/instances?jobType=RunNotebook`, {});
      console.log(`Trigger: ${t.status}`);
    }
  }
}

main().catch(e => console.error(e));
