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
    const r = https.request(o, (res) => { let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve({ status: res.statusCode, data: d })); });
    r.on("error", (e) => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function main() {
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
        isHidden = false
        column BrandId: string
        column Quarter: string
        column LivesCoveredPct: double
        column PatientSharePct: double
        column NetPrice: double
        column RevenueM: double
    }
    table TherapyAreas {
        isHidden = false
        column TherapyArea: string
    }
  }`;

  const body = {
    displayName: "PharmaModel",
    type: "SemanticModel",
    definition: {
      parts: [{
        name: "definition/model.tmdl",
        path: "definition/model.tmdl",
        payload: Buffer.from(tmdl, "utf-8").toString("base64"),
        payloadType: "InlineBase64"
      }]
    }
  };

  console.log("Creating PharmaModel SemanticModel...\n");
  const r = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items`, { method: "POST" }, JSON.stringify(body));
  console.log("Status:", r.status);
  try { console.log("Response:", JSON.stringify(JSON.parse(r.data), null, 2).slice(0, 1000)); }
  catch { console.log("Response:", r.data.slice(0, 1000)); }
}

main();
