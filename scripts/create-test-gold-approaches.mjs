import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  const cells = [{
    cell_type: "code",
    source: [
      "# Try different write approaches to Gold\n",
      "from pyspark.sql.functions import *\n",
      "from pyspark.sql.types import *\n",
      "\n",
      "ws_id = \"2d243036-626c-4e6a-86ac-c68f130c70f2\"\n",
      "silver_id = \"f22c6173-1d38-4bca-bf45-a84e357f49e9\"\n",
      "gold_id = \"a8049819-1163-431c-a72a-d26d517746b8\"\n",
      "sp = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\" + silver_id\n",
      "gp = \"abfss://\" + ws_id + \"@onelake.dfs.fabric.microsoft.com/\" + gold_id\n",
      "\n",
      "print(\"Reading Silver Patient...\")\n",
      "p = spark.read.format(\"delta\").load(sp + \"/Tables/Patient\")\n",
      "print(\"Count: \" + str(p.count()))\n",
      "\n",
      "print(\"\\nApproach 1: Direct Delta write to Gold...\")\n",
      "try:\n",
      "    test = p.select(\"id\", \"gender\").limit(10)\n",
      "    test.write.mode(\"overwrite\").format(\"delta\").save(gp + \"/Tables/Approach1Test\")\n",
      "    print(\"  OK\")\n",
      "except Exception as e:\n",
      "    print(\"  FAILED: \" + str(e)[:200])\n",
      "\n",
      "print(\"\\nApproach 2: Write to Bronze first, then verify Gold access...\")\n",
      "try:\n",
      "    test.write.mode(\"overwrite\").format(\"delta\").save(sp + \"/Tables/GoldBridge\")\n",
      "    print(\"  Silver write OK\")\n",
      "except Exception as e:\n",
      "    print(\"  FAILED: \" + str(e)[:200])\n",
      "\n",
      "print(\"\\nApproach 3: Try writing to Gold using relative path...\")\n",
      "try:\n",
      "    test.write.mode(\"overwrite\").format(\"delta\").option(\"path\", gp + \"/Tables/Approach3Test\").saveAsTable(\"Approach3Test\")\n",
      "    print(\"  OK (saveAsTable)\")\n",
      "except Exception as e:\n",
      "    print(\"  FAILED: \" + str(e)[:200])\n",
      "\n",
      "print(\"\\nApproach 4: Check if gold Lakehouse is accessible at all...\")\n",
      "try:\n",
      "    # Try reading from Gold\n",
      "    g = spark.read.format(\"delta\").load(gp + \"/Tables\")\n",
      "    print(\"  Gold Tables dir readable\")\n",
      "except Exception as e:\n",
      "    print(\"  FAILED: \" + str(e)[:200])\n",
      "\n",
      "print(\"\\nDone\")\n",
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
    req.write(JSON.stringify({ displayName: "etl_test_gold_approaches", definition: { format: "ipynb", parts: [{ path: "notebook-content.ipynb", payload, payloadType: "InlineBase64" }] } }));
    req.end();
  });
  console.log("Create: " + r.status);
  await new Promise((r) => setTimeout(r, 3000));

  const items = await new Promise((resolve) => {
    https.get(new URL("https://api.fabric.microsoft.com/v1/workspaces/" + wsId + "/items?type=Notebook"), { headers: { Authorization: "Bearer " + t.fabric } }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve(JSON.parse(d).value || []));
    });
  });
  const nb2 = items.find((n) => n.displayName === "etl_test_gold_approaches");
  if (nb2) {
    writeFileSync("C:\\Users\\AnkitMathur\\fabric-data-app-poc\\.test-gold-approach-nb-id.txt", nb2.id);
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
