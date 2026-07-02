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
      // Capture headers
      const headers = {};
      for (const [k, v] of Object.entries(res.headers)) headers[k] = Array.isArray(v) ? v.join(", ") : v;
      
      res.on("data", (c) => (d += c));
      res.on("end", () => resolve({ status: res.statusCode, headers, data: d }));
    });
    r.on("error", (e) => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function main() {
  const tmdl = `model {
    culture "en-US"
    table Brands {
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

  const platformSettings = JSON.stringify({
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/platformSettings.json",
    compatibilityLevel: 1600,
    modelName: "PharmaModel"
  });

  const body = {
    displayName: "PharmaModel",
    type: "SemanticModel",
    definition: {
      parts: [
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

  console.log("Creating PharmaModel with platform settings...\n");
  const r = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items`, { method: "POST" }, JSON.stringify(body));
  console.log("Status:", r.status);
  console.log("Headers:", JSON.stringify(r.headers));
  console.log("Body:", r.data || "(empty)");
  
  // If 202, poll for the item
  if (r.status === 202) {
    console.log("\nPolling for item...");
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 5000));
      const u2 = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items?type=SemanticModel`);
      const p = await new Promise((resolve) => {
        https.get({ hostname: u2.hostname, path: u2.pathname + u2.search, headers: { Authorization: "Bearer " + t.fabric } }, (res2) => {
          let d = ""; res2.on("data", c => d += c); res2.on("end", () => resolve({ status: res2.statusCode, data: d }));
        }).on("error", e => resolve({ error: e.message }));
      });
      const j = JSON.parse(p.data);
      const model = (j.value || []).find(i => i.displayName === "PharmaModel");
      if (model) {
        console.log(`✅ Found PharmaModel: ${model.id} provisioned`);
        return;
      }
      process.stdout.write(".");
    }
    console.log("\n⚠️  PharmaModel still not found after 2.5min");
  }
}

main();
