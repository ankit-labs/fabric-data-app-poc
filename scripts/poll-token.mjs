#!/usr/bin/env node
import * as https from "node:https";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

async function getToken() {
  const stateFile = join(ROOT, ".provision-state.json");
  if (!existsSync(stateFile)) { console.error("No .provision-state.json found"); process.exit(1); }
  const state = JSON.parse(readFileSync(stateFile, "utf-8"));
  if (!state.device_code) { console.error("No device_code in state"); process.exit(1); }

  console.log("Polling for token…");
  const tenantId = "46291a50-1f91-4d98-9daf-cdb4b09d7cd6";
  const clientId = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const pollBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: clientId,
    device_code: state.device_code,
  }).toString();

  for (let i = 0; i < 180; i++) {
    const tr = await httpsReq(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }
    }, pollBody);
    if (tr.ok) {
      console.log("✅ Token obtained");
      writeFileSync(join(ROOT, ".fabrictoken"), JSON.stringify({
        fabric: tr.data.access_token,
        refresh: tr.data.refresh_token,
        expiresAt: Date.now() + tr.data.expires_in * 1000
      }, null, 2), "utf-8");
      console.log("Saved to .fabrictoken");

      // Now get storage token via refresh
      console.log("Getting storage token…");
      const sBody = new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: tr.data.refresh_token,
        scope: "https://storage.azure.com/.default",
      }).toString();
      const sr = await httpsReq(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, sBody);
      if (sr.ok) {
        const tc = JSON.parse(readFileSync(join(ROOT, ".fabrictoken"), "utf-8"));
        tc.storage = sr.data.access_token;
        writeFileSync(join(ROOT, ".fabrictoken"), JSON.stringify(tc, null, 2), "utf-8");
        console.log("✅ Storage token also saved");
      } else {
        console.log("⚠️ Could not get storage token:", sr.data?.error || sr.status);
      }
      return;
    }
    const err = tr.data?.error;
    if (err === "authorization_pending") { process.stdout.write("."); await sleep(3000); continue; }
    if (err === "slow_down") { await sleep(5000); continue; }
    if (err === "expired_token" || tr.status === 400) {
      console.error("\n❌ Device code expired. Need a new code.");
      process.exit(1);
    }
    console.error(`\n❌ ${err}: ${tr.data?.error_description}`);
    process.exit(1);
  }
  console.error("\n❌ Timed out");
  process.exit(1);
}

function httpsReq(url, opts = {}, body = null) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const o = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: {}, ...opts };
    const req = https.request(o, (res) => {
      let d = "";
      res.on("data", c => d += c);
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: safeParse(d) }));
    });
    req.on("error", e => resolve({ error: e.message }));
    if (body) req.write(body);
    req.end();
  });
}
function safeParse(s) { try { return JSON.parse(s); } catch { return s; } }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

getToken();
