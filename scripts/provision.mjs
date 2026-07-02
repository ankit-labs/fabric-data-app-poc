#!/usr/bin/env node
/**
 * Provision Fabric Lakehouse + data + Semantic Model.
 *
 * Usage: node scripts/provision.mjs
 *        (first run: authenticates via device code; caches tokens)
 *
 * Steps:
 *   1. Authenticate (Fabric API + Storage scopes) — user enters code once
 *   2. Create/verify Lakehouse "PharmaMarketAccess"
 *   3. Upload CSV files via OneLake DFS
 *   4. Create SemanticModel "PharmaModel"
 *   5. Update fabric.yaml + regenerate TS config
 */

import * as https from "node:https";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const TOKEN_FILE = join(ROOT, ".fabrictoken");
const STATE_FILE = join(ROOT, ".provision-state.json");

const CFG = {
  tenantId: "46291a50-1f91-4d98-9daf-cdb4b09d7cd6",
  workspaceId: "2d243036-626c-4e6a-86ac-c68f130c70f2",
  clientId: "04b07795-8ddb-461a-bbee-02f9e1bf7b46",  // Azure CLI
  lakehouseName: "PharmaMarketAccess",
  modelName: "PharmaModel",
};

/* ── HTTP / Helpers ── */

function httpsReq(url, opts = {}, body = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const o = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: {}, ...opts };
    const req = https.request(o, (res) => {
      let d = "";
      res.on("data", c => d += c);
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: safeParse(d), raw: d }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}
function safeParse(s) { try { return JSON.parse(s); } catch { return s; } }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ── Token management ── */

let _tokens = {};

function saveTokens(data) {
  const t = { fabric: data.access_token, refresh: data.refresh_token, expiresAt: Date.now() + data.expires_in * 1000 };
  writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2), "utf-8");
  _tokens = t;
}

function loadCachedTokens() {
  if (!existsSync(TOKEN_FILE)) return false;
  try {
    const t = JSON.parse(readFileSync(TOKEN_FILE, "utf-8"));
    if (t.fabric && t.expiresAt > Date.now()) { _tokens = t; return true; }
    // Try refresh if expired
    if (t.refresh) { console.log("   🔄 Token expired — refreshing…"); return false; }
    return false;
  } catch { return false; }
}

async function deviceCodeAuth(scope) {
  const dc = await httpsReq(
    `https://login.microsoftonline.com/${CFG.tenantId}/oauth2/v2.0/devicecode`,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } },
    new URLSearchParams({ client_id: CFG.clientId, scope }).toString()
  );
  if (!dc.ok) throw new Error(`Device code failed: ${JSON.stringify(dc.data)}`);

  console.log(`   📋 Go to: ${dc.data.verification_uri}`);
  console.log(`   🔑 Enter code: ${dc.data.user_code}\n`);
  process.stdout.write("   Waiting…");

  const pollBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: CFG.clientId,
    device_code: dc.data.device_code,
  }).toString();
  const tokenUrl = `https://login.microsoftonline.com/${CFG.tenantId}/oauth2/v2.0/token`;
  const deadline = Date.now() + dc.data.expires_in * 1000;

  while (Date.now() < deadline) {
    const tr = await httpsReq(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, pollBody);
    if (tr.ok) { console.log(" ✅\n"); return tr.data; }
    const err = tr.data?.error;
    if (err === "authorization_pending") { process.stdout.write("."); await sleep(3000); continue; }
    if (err === "slow_down") { await sleep(5000); continue; }
    throw new Error(`Auth error: ${tr.data?.error_description || tr.data?.error}`);
  }
  throw new Error("Auth timed out");
}

async function ensureTokens() {
  if (loadCachedTokens()) { console.log("🔑 Using cached tokens\n"); return; }

  console.log("🔐 Authenticating (1/2) — Fabric API scope…");
  const fData = await deviceCodeAuth("https://api.fabric.microsoft.com/.default");
  saveTokens(fData);

  // Use refresh token to get a storage-scoped token (no user interaction needed)
  console.log("🔐 Getting storage token via refresh…");
  const refreshBody = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: CFG.clientId,
    refresh_token: fData.refresh_token,
    scope: "https://storage.azure.com/.default",
  }).toString();

  const sResp = await httpsReq(
    `https://login.microsoftonline.com/${CFG.tenantId}/oauth2/v2.0/token`,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } },
    refreshBody
  );

  if (sResp.ok) {
    _tokens.storage = sResp.data.access_token;
    const tc = JSON.parse(readFileSync(TOKEN_FILE, "utf-8"));
    tc.storage = sResp.data.access_token;
    writeFileSync(TOKEN_FILE, JSON.stringify(tc, null, 2), "utf-8");
    console.log("   ✅ Storage token acquired\n");
  } else {
    console.log("   ⚠️  Storage token refresh failed, will try device code");
    console.log("   🔐 Authenticating (2/2) — Storage scope…");
    const sData = await deviceCodeAuth("https://storage.azure.com/.default");
    const tc = JSON.parse(readFileSync(TOKEN_FILE, "utf-8"));
    tc.storage = sData.access_token;
    writeFileSync(TOKEN_FILE, JSON.stringify(tc, null, 2), "utf-8");
    _tokens.storage = sData.access_token;
    console.log("   ✅ Storage token acquired\n");
  }
}

function getToken(which = "fabric") {
  if (which === "storage" && _tokens.storage) return _tokens.storage;
  return _tokens.fabric;
}

/* ── Fabric API wrappers ── */

async function fabric(method, path, body, token) {
  const t = token || _tokens.fabric;
  const opts = { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } };
  return httpsReq(`https://api.fabric.microsoft.com/v1${path}`, opts, body ? JSON.stringify(body) : null);
}
const fGet = (p, t) => fabric("GET", p, null, t);
const fPost = (p, b, t) => fabric("POST", p, b, t);

async function getExistingItem(type, name, token) {
  const list = await fGet(`/workspaces/${CFG.workspaceId}/items?type=${type}`, token);
  if (list.ok && Array.isArray(list.data?.value)) {
    return list.data.value.find(i => i.displayName === name) || null;
  }
  return null;
}

async function createItem(displayName, type, token, additional = {}) {
  const existing = await getExistingItem(type, displayName, token);
  if (existing) {
    console.log(`   📍 Found existing ${type} "${displayName}" (${existing.id})`);
    return existing;
  }
  const body = { displayName, type, ...additional };
  const resp = await fPost(`/workspaces/${CFG.workspaceId}/items`, body, token);
  if (resp.ok) {
    console.log(`   ✅ Created ${type}: ${displayName} (${resp.data.id})`);
    waitProvisioning(resp.data.id, token).catch(() => {});
    return resp.data;
  }
  if (resp.status === 409) {
    const e2 = await getExistingItem(type, displayName, token);
    if (e2) { console.log(`   📍 Found existing ${type} "${displayName}" (${e2.id}`); return e2; }
  }
  throw new Error(`Create ${type} failed: ${JSON.stringify(resp.data)}`);
}

async function waitProvisioning(itemId, token) {
  // The API omits provisioningStatus once complete. If absent, we're done.
  for (let i = 0; i < 30; i++) {
    const r = await fGet(`/workspaces/${CFG.workspaceId}/items/${itemId}`, token);
    if (r.ok) {
      const s = r.data?.provisioningStatus;
      if (!s || s === "Succeeded") return r.data;
      if (s === "Failed") throw new Error(`Provisioning failed: ${JSON.stringify(r.data)}`);
    }
    await sleep(5000);
  }
  console.log("   ⚠️  Provisioning check done (may still be provisioning in background)");
}

/* ── Phase 2: Lakehouse ── */

async function provisionLakehouse(token) {
  if (existsSync(STATE_FILE)) {
    const s = JSON.parse(readFileSync(STATE_FILE, "utf-8"));
    if (s.lakehouseId) { console.log(`📦 Lakehouse: ${s.lakehouseId}\n`); return s.lakehouseId; }
  }

  console.log("📦 Creating Lakehouse…");
  const item = await createItem(CFG.lakehouseName, "Lakehouse", token);
  const id = item.id;
  writeFileSync(STATE_FILE, JSON.stringify({ lakehouseId: id }, null, 2), "utf-8");
  return id;
}

/* ── Phase 3: Upload CSVs ── */

function generateData() {
  const brands = [
    ["brand-a","OncoGuard","Oncology",true,78,2,35,19200,12500,32,520],
    ["brand-b","CardioVive","Cardiology",true,65,3,28,11400,8200,22,310],
    ["brand-c","NeuroCalm","Neurology",true,45,3,22,22500,15000,15,180],
    ["comp-x","ChemoShield","Oncology",false,82,2,40,19700,11800,38,610],
    ["comp-y","VascuCare","Cardiology",false,70,2,32,11600,7900,28,380],
    ["comp-z","SynapseRx","Neurology",false,55,3,25,21800,14200,18,210],
  ];
  const quarters = ["Q1 2025","Q2 2025","Q3 2025","Q4 2025","Q1 2026","Q2 2026"];

  let bCsv = "id,name,therapyArea,isOwnBrand,livesCoveredPct,formularyTier,rebatePct,grossPrice,netPrice,patientSharePct,annualRevenueM\n";
  for (const b of brands) bCsv += b.join(",") + "\n";

  function seeded(s) { let seed = s; return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  let mCsv = "brandId,quarter,livesCoveredPct,patientSharePct,netPrice,revenueM\n";
  for (const b of brands) {
    const rng = seeded(b[0].charCodeAt(b[0].length - 1) * 1000 + 42);
    quarters.forEach((q, i) => {
      const drift = (i - 2.5) * 2;
      const lc = Math.round(Math.min(95, Math.max(20, b[4] + drift + rng() * 4)));
      const ps = Math.round(Math.min(90, Math.max(5, b[9] + drift * 0.8 + rng() * 3)));
      const np = Math.round(b[8] + drift * 150 + (rng() - 0.5) * 200);
      const rev = Math.round(b[10] / 4 + drift * 3 + (rng() - 0.5) * 5);
      mCsv += `${b[0]},${q},${lc},${ps},${np},${rev}\n`;
    });
  }
  return {
    "brands.csv": bCsv,
    "quarterly_metrics.csv": mCsv,
    "therapy_areas.csv": "therapyArea\nOncology\nCardiology\nNeurology\n"
  };
}

async function uploadFiles(lakehouseId, token) {
  console.log("📁 Uploading CSV files…");
  const files = generateData();
  const dfs = `https://onelake.dfs.fabric.microsoft.com/${CFG.workspaceId}/${lakehouseId}`;
  const st = getToken("storage");

  // ADLS Gen2 two-step upload: create empty file → append data → flush
  for (const [name, content] of Object.entries(files)) {
    const buf = Buffer.from(content, "utf-8");
    const base = `${dfs}/Files/${name}`;

    for (const [label, tok] of [["storage", st], ["fabric", token]]) {
      if (!tok) continue;
      process.stdout.write(`   📄 ${name} (${label})… `);

      // Step 1: Create empty file
      const r1 = await httpsReq(`${base}?resource=file`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${tok}`, "x-ms-version": "2020-10-02", "Content-Length": "0" },
      });
      if (!r1.ok && r1.status !== 409) {
        process.stdout.write(`create=${r1.status} `);
        continue;
      }

      // Step 2: Append data
      const r2 = await httpsReq(`${base}?action=append&position=0`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${tok}`, "x-ms-version": "2020-10-02", "Content-Type": "application/octet-stream", "Content-Length": String(buf.length) },
      }, content);
      if (!r2.ok) {
        process.stdout.write(`append=${r2.status} `);
        continue;
      }

      // Step 3: Flush
      const r3 = await httpsReq(`${base}?action=flush&position=${buf.length}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${tok}`, "x-ms-version": "2020-10-02", "Content-Length": "0" },
      });
      if (r3.ok) { console.log("✅"); break; }
      process.stdout.write(`flush=${r3.status} `);
    }
  }
  console.log("");
}

/* ── Phase 4: Semantic Model ── */

async function createSemanticModel(token) {
  if (existsSync(STATE_FILE)) {
    const s = JSON.parse(readFileSync(STATE_FILE, "utf-8"));
    if (s.semanticModelId) { console.log(`📐 SemanticModel: ${s.semanticModelId}\n`); return s.semanticModelId; }
  }

  console.log("📐 Creating SemanticModel…");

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
`;

  const body = {
    displayName: CFG.modelName,
    type: "SemanticModel",
    definition: {
      parts: [{ name: "definition/model.tmdl", path: "definition/model.tmdl", payload: Buffer.from(tmdl, "utf-8").toString("base64"), payloadType: "InlineBase64" }]
    }
  };

  const resp = await fPost(`/workspaces/${CFG.workspaceId}/items`, body, token);
  if (resp.ok) {
    console.log(`   ✅ Created: ${resp.data.id}`);
    writeFileSync(STATE_FILE, JSON.stringify({ ...JSON.parse(readFileSync(STATE_FILE, "utf-8")), semanticModelId: resp.data.id }, null, 2), "utf-8");
    return resp.data.id;
  }
  if (resp.status === 409) {
    const existing = await getExistingItem("SemanticModel", CFG.modelName, token);
    if (existing) {
      console.log(`   📍 Found existing: ${existing.id}`);
      writeFileSync(STATE_FILE, JSON.stringify({ ...JSON.parse(readFileSync(STATE_FILE, "utf-8")), semanticModelId: existing.id }, null, 2), "utf-8");
      return existing.id;
    }
  }
  console.log(`   ⚠️  API returned ${resp.status}: ${JSON.stringify(resp.data).slice(0, 300)}`);
  console.log("   ℹ️  Will create via portal instead\n");
  return null;
}

/* ── Phase 5: Update fabric.yaml ── */

function updateConfig(semanticModelId) {
  console.log("🔗 Updating fabric.yaml…");

  const yamlPath = join(ROOT, "fabric.yaml");
  let content = readFileSync(yamlPath, "utf-8");

  const newEntry = `      pharmaModel:\n        workspaceId: me\n        itemId: ${semanticModelId || '<REPLACE_WITH_MODEL_ID>'}`;

  if (content.includes("pharmaModel:")) {
    content = content.replace(
      /pharmaModel:\s*\n\s+workspaceId: me\s*\n\s+itemId: [^\n]+/,
      `pharmaModel:\n        workspaceId: me\n        itemId: ${semanticModelId || '<REPLACE_WITH_MODEL_ID>'}`
    );
  } else {
    content = content.replace(
      /(pocModel:\s*\n\s+workspaceId: me\s*\n\s+itemId: [^\n]+\n)/,
      `$1${newEntry}\n`
    );
  }
  writeFileSync(yamlPath, content, "utf-8");

  if (semanticModelId) {
    console.log("   ✅ Updated\n");
    // Regenerate TS
    console.log("⚡ Generating TypeScript config…");
    try {
      execSync("npx fabric-app-data generate -o src/fabric.generated.ts", { cwd: ROOT, stdio: "pipe" });
      console.log("   ✅ Done\n");
    } catch (e) {
      console.log(`   ⚠️  ${e.message}\n`);
    }
  } else {
    console.log("   ⚠️  No model ID — placeholder added. Update itemId manually after creating the model.\n");
  }
}

/* ── MAIN ── */

async function main() {
  console.log("╔════════════════════════════════════════╗");
  console.log("║  Fabric Lakehouse + Semantic Model     ║");
  console.log("╚════════════════════════════════════════╝\n");

  await ensureTokens();
  const ft = getToken("fabric");
  const st = getToken("storage");

  const lakehouseId = await provisionLakehouse(ft);
  console.log(`   OneLake DFS: https://onelake.dfs.fabric.microsoft.com/${CFG.workspaceId}/${lakehouseId}\n`);

  // Upload (try storage token first, fallback to fabric)
  await uploadFiles(lakehouseId, ft);

  // Semantic model
  const smId = await createSemanticModel(ft);

  // Update config
  updateConfig(smId);

  // Summary
  console.log("╔════════════════════════════════════════╗");
  console.log("║  Summary                               ║");
  console.log("╠════════════════════════════════════════╣");
  console.log(`║  Lakehouse:  ${CFG.lakehouseName}           ║`);
  console.log(`║  ID:         ${lakehouseId}  ║`);
  if (smId) {
    console.log(`║  Model:      ${CFG.modelName}                ║`);
    console.log(`║  ID:         ${smId}  ║`);
  } else {
    console.log(`║  Model:      Create in portal → SemanticModel ║`);
  }
  console.log("╚════════════════════════════════════════╝\n");

  if (!smId) {
    console.log("📋 Next steps:");
    console.log("  1. Go to https://app.fabric.microsoft.com");
    console.log("  2. Open Lakehouse → create Delta tables from Files/*.csv");
    console.log("  3. Create SemanticModel 'PharmaModel' from Lakehouse");
    console.log("  4. Copy the item ID into fabric.yaml (pharmaModel.itemId)");
    console.log("  5. Run: npx fabric-app-data generate -o src/fabric.generated.ts\n");
  }
}

main().catch(e => { console.error("\n❌", e); process.exit(1); });
