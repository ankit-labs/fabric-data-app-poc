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
    const r = https.request(o, (res) => { let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, data: d })); });
    r.on("error", e => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function createModel(parts, name) {
  const body = { displayName: name, type: "SemanticModel", definition: { parts } };
  process.stdout.write(`\n"${name}" → `);
  const r = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items`, { method: "POST" }, JSON.stringify(body));
  if (r.status === 202 && r.headers.location) {
    const opUrl = r.headers.location;
    for (let i = 0; i < 15; i++) {
      await new Promise(r => setTimeout(r, 10000));
      const u = new URL(opUrl);
      const pr = await new Promise((resolve) => {
        https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { Authorization: "Bearer " + t.fabric } }, (res2) => {
          let d = ""; res2.on("data", c => d += c); res2.on("end", () => resolve({ data: d }));
        }).on("error", e => resolve({ error: e.message }));
      });
      const op = JSON.parse(pr.data);
      process.stdout.write(`${op.status} `);
      if (op.status === "Succeeded") { console.log("✅"); return; }
      if (op.status === "Failed") { 
        console.log("\n   ❌", (op.error?.message || "").slice(0, 200)); 
        return; 
      }
    }
  } else {
    console.log(`${r.status}: ${(r.data || "").slice(0, 200)}`);
  }
}

function makeParts(pbismExtra = {}, extraFiles = []) {
  const parts = [
    {
      name: "definition.pbism",
      path: "definition.pbism",
      payload: Buffer.from(JSON.stringify({
        $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json",
        version: "1.0",
        ...pbismExtra
      }), "utf-8").toString("base64"),
      payloadType: "InlineBase64"
    },
    {
      name: "model.bim",
      path: "model.bim",
      payload: null, // fill in per variant
      payloadType: "InlineBase64"
    },
    ...extraFiles
  ];
  return parts;
}

async function main() {
  // Test various compatibilityLevel values
  for (const cl of [1563, 1564, 1565, 1566, 1567, 1600, 1603, 1604]) {
    const model = JSON.stringify({
      name: `Model_${cl}`,
      compatibilityLevel: cl,
      model: {
        culture: "en-US",
        tables: [{
          name: "Brands",
          columns: [
            { name: "Id", dataType: "string", sourceColumn: "Id" }
          ]
        }]
      }
    });
    const parts = makeParts();
    parts[1].payload = Buffer.from(model, "utf-8").toString("base64");
    await createModel(parts, `Model_CL${cl}`);
  }

  // Also try with TMDL instead of model.bim using pbism 1.1.0
  const tmdl = `model { culture "en-US" table Brands { column Id: string } }`;
  const tmdlParts = [
    {
      name: "definition.pbism",
      path: "definition.pbism",
      payload: Buffer.from(JSON.stringify({
        $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.1.0/schema.json",
        version: "1.1"
      }), "utf-8").toString("base64"),
      payloadType: "InlineBase64"
    },
    {
      name: "definition/model.tmdl",
      path: "definition/model.tmdl",
      payload: Buffer.from(tmdl, "utf-8").toString("base64"),
      payloadType: "InlineBase64"
    }
  ];
  await createModel(tmdlParts, "Model_TMDL");
}

main();
