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
    const o = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" }, ...opts };
    const r = https.request(o, (res) => { let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve({ status: res.statusCode, data: d })); });
    r.on("error", (e) => resolve({ error: e.message }));
    if (body) r.write(body);
    r.end();
  });
}

async function main() {
  const tmdl = `model {
    culture "en-US"
    table Test {
        isHidden = false
        column Id: string
    }
  }`;

  const variants = [
    { label: "no payloadType", payloadType: undefined },
    { label: "Inline (string)", payloadType: "Inline" },
    { label: "inline (lower)", payloadType: "inline" },
    { label: "InlineBase64", payloadType: "InlineBase64" },
    { label: "inlinebase64", payloadType: "inlinebase64" },
    { label: "Default", payloadType: "Default" },
    { label: "String (random)", payloadType: "String" },
  ];

  for (const v of variants) {
    console.log(`\n--- ${v.label} ---`);
    const parts = [{ name: "model.tmdl", content: tmdl }];
    if (v.payloadType) parts[0].payloadType = v.payloadType;

    const body = { displayName: `TestModel_${Date.now()}`, type: "SemanticModel", definition: { parts } };
    const r = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items`, { method: "POST" }, JSON.stringify(body));
    console.log(`${r.status}: ${r.data.slice(0, 350)}`);
    if (r.status === 201 || r.status === 202) {
      const j = JSON.parse(r.data);
      console.log(`   ✅ Created: ${j.id}`);
      // Delete test item
      const dr = await req(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/items/${j.id}`, { method: "DELETE" });
      console.log(`   🗑️  Deleted: ${dr.status}`);
      break; // Found working value, stop
    }
  }
}
main();
