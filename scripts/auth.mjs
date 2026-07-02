#!/usr/bin/env node
/**
 * Authenticate with Azure AD via device code flow and save token.
 * Usage: node scripts/auth.mjs
 * Output: Saves token to .fabrictoken
 */
import * as https from "node:https";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const TENANT_ID = "46291a50-1f91-4d98-9daf-cdb4b09d7cd6";
const CLIENT_ID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";  // Azure CLI
const SCOPE = "https://api.fabric.microsoft.com/.default";

function httpsRequest(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: {}, ...options };
    const req = https.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => data += c);
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: safeParse(data), raw: data }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function safeParse(s) { try { return JSON.parse(s); } catch { return s; } }

async function main() {
  console.log("🔐 Authenticating…");
  const dc = await httpsRequest(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/devicecode`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  }, new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE }).toString());

  if (!dc.ok) { console.error("❌", dc.data); process.exit(1); }

  console.log(`\n   📋 Go to: ${dc.data.verification_uri}`);
  console.log(`   🔑 Enter code: ${dc.data.user_code}\n`);
  process.stdout.write("   Waiting for you to authenticate…");

  const tokenUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;
  const pollBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: CLIENT_ID,
    device_code: dc.data.device_code,
  }).toString();

  const deadline = Date.now() + dc.data.expires_in * 1000;
  while (Date.now() < deadline) {
    const tr = await httpsRequest(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, pollBody);
    if (!tr.ok) {
      const err = tr.data?.error;
      if (err === "authorization_pending") { process.stdout.write("."); await sleep(3000); continue; }
      if (err === "slow_down") { await sleep(5000); continue; }
      console.error("\n❌", tr.data); process.exit(1);
    }
    console.log("\n   ✅ Authenticated!\n");
    writeFileSync(join(ROOT, ".fabrictoken"), tr.data.access_token, "utf-8");
    console.log("   💾 Token saved to .fabrictoken");
    break;
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
main().catch(e => { console.error(e); process.exit(1); });
