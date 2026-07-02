import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Minimal: copy Patient to Gold\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "gold_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "abfss = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\"\n",
      "\n",
      "print(\"Step 1: Read Patient from Silver...\")\n",
      "p = spark.read.format(\"delta\").load(abfss + silver_id + \"/Tables/Patient\")\n",
      "print(\"Count: \" + str(p.count()))\n",
      "\n",
      "print(\"Step 2: Select limited columns...\")\n",
      "simple = p.select(\"id\", \"gender\")\n",
      "print(\"Selected \" + str(simple.count()) + \" rows\")\n",
      "\n",
      "print(\"Step 3: Write to Gold...\")\n",
      "simple.write.mode(\"overwrite\").format(\"delta\").save(abfss + gold_id + \"/Tables/person_simple\")\n",
      "print(\"Write OK\")\n",
      "\n",
      "print(\"Step 4: Read back...\")\n",
      "v = spark.read.format(\"delta\").load(abfss + gold_id + \"/Tables/person_simple\")\n",
      "print(\"Gold count: \" + str(v.count()))\n",
      "\n",
      "print(\"Step 5: Write full person with simple ID...\")\n",
      "person = p.select(\n",
      "  monotonically_increasing_id().alias(\"person_id\"),\n",
      "  col(\"id\").alias(\"person_source_value\"),\n",
      "  col(\"gender\").alias(\"gender_source_value\"),\n",
      "  lit(0).alias(\"gender_concept_id\"),\n",
      "  lit(0).alias(\"year_of_birth\"),\n",
      "  lit(\"Patient\").alias(\"SourceTable\"),\n",
      ")\n",
      "print(\"Writing \" + str(person.count()) + \" rows...\")\n",
      "person.write.mode(\"overwrite\").format(\"delta\").save(abfss + gold_id + \"/Tables/person\")\n",
      "print(\"Person write OK\")\n",
      "\n",
      "v = spark.read.format(\"delta\").load(abfss + gold_id + \"/Tables/person\")\n",
      "print(\"Gold person: \" + str(v.count()) + \" rows\")\n",
      "print(\"Done!\")\n",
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
    req.write(JSON.stringify({ displayName: "etl_gold_person_only", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items.find((n) => n.displayName === "etl_gold_person_only");
  if (nb2) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.gold-person-nb-id.txt", nb2.id);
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
