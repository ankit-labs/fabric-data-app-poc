#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const t = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

function req(url, opts, body) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const o = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "POST", headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" }, ...opts };
    const r = https.request(o, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, data: d }));
    });
    r.on("error", (e) => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function main() {
  // TMDL format
  const tmdl = `model {
    culture "en-US"
    table Brands {
        isHidden = false
        column Id: string
        column Name: string
        column TherapyArea: string
        column IsOwnBrand: boolean
        column LivesCoveredPct: double
        column FormularyTier: int
        column RebatePct: double
        column GrossPrice: double
        column NetPrice: double
        column PatientSharePct: double
        column AnnualRevenueM: double
    }
    table QuarterlyMetrics {
        column BrandId: string
        column Quarter: string
        column LivesCoveredPct: double
        column PatientSharePct: double
        column NetPrice: double
        column RevenueM: double
    }
    table TherapyAreas {
        column TherapyArea: string
    }
  }`;

  const pbism = JSON.stringify({
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.1.0/schema.json",
    version: "1.1"
  });

  const platformSettings = JSON.stringify({
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/platformSettings.json",
    compatibilityLevel: 1600,
    modelName: "PharmaModel"
  });

  const body = {
    displayName: "PharmaModel",
    type: "SemanticModel",
    description: "Pharma market access data from Lakehouse CSVs",
    definition: {
      parts: [
        {
          name: "definition.pbism",
          path: "definition.pbism",
          payload: Buffer.from(pbism, "utf-8").toString("base64"),
          payloadType: "InlineBase64"
        },
        {
          name: "definition/model.tmdl",
          path: "definition/model.tmdl",
          payload: Buffer.from(tmdl, "utf-8").toString("base64"),
          payloadType: "InlineBase64"
        },
        {
          name: "definition/platformSettings.json",
          path: "definition/platformSettings.json",
          payload: Buffer.from(platformSettings, "utf-8").toString("base64"),
          payloadType: "InlineBase64"
        }
      ]
    }
  };

  console.log("Creating PharmaModel with pbism + platform + tmdl...\n");
  const r = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items`, { method: "POST" }, JSON.stringify(body));
  console.log("Status:", r.status);
  if (r.headers.location) console.log("Operation:", r.headers.location);
  if (r.data) console.log("Body:", r.data.slice(0, 300));

  // Poll operation
  if (r.status === 202 && r.headers.location) {
    const opUrl = r.headers.location;
    console.log("\nPolling operation...");
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 10000));
      const u = new URL(opUrl);
      const pr = await new Promise((resolve) => {
        https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: "Bearer " + t.fabric } }, (res2) => {
          let d = ""; res2.on("data", c => d += c); res2.on("end", () => resolve({ status: res2.statusCode, data: d }));
        }).on("error", e => resolve({ error: e.message }));
      });
      try {
        const op = JSON.parse(pr.data);
        console.log(`  [${i+1}] ${op.status} (${op.percentComplete || "?"}%)`);
        if (op.status === "Succeeded") {
          console.log("\n✅ Succeeded!");
          console.log(JSON.stringify(op, null, 2).slice(0, 1000));
          
          // List items to find the new model
          const lu = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items?type=SemanticModel`);
          const lr = await new Promise((resolve) => {
            https.get({ hostname: lu.hostname, path: lu.pathname + lu.search, headers: { Authorization: "Bearer " + t.fabric } }, (res2) => {
              let d = ""; res2.on("data", c => d += c); res2.on("end", () => resolve({ data: d }));
            }).on("error", e => resolve({ error: e.message }));
          });
          const items = JSON.parse(lr.data);
          const model = (items.value || []).find(i => i.displayName === "PharmaModel");
          if (model) console.log(`\n📦 Item ID: ${model.id}`);
          return;
        }
        if (op.status === "Failed") {
          console.log("\n❌ Failed:", JSON.stringify(op.error, null, 2));
          return;
        }
      } catch(e) {
        console.log(`  [${i+1}] ${pr.status} ${pr.data?.slice(0,200)}`);
      }
    }
  }
}

main();
