import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const CLIENT_ID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";

async function deviceFlow(scope, label) {
  const res = await new Promise((resolve) => {
    const body = `client_id=${CLIENT_ID}&scope=${encodeURIComponent(scope)}`;
    const req = https.request({ hostname: "login.microsoftonline.com", path: "/common/oauth2/v2.0/devicecode", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, (r) => {
      let d = ""; r.on("data", c => d += c); r.on("end", () => resolve(JSON.parse(d)));
    });
    req.write(body); req.end();
  });

  console.log(`\n${label}: Go to ${res.verification_uri} and enter code: ${res.user_code}`);
  console.log("Waiting...");

  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const tok = await new Promise((resolve) => {
      const body = `client_id=${CLIENT_ID}&grant_type=device_code&device_code=${encodeURIComponent(res.device_code)}`;
      const req = https.request({ hostname: "login.microsoftonline.com", path: "/common/oauth2/v2.0/token", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, (r) => {
        let d = ""; r.on("data", c => d += c); r.on("end", () => resolve(JSON.parse(d)));
      });
      req.write(body); req.end();
    });
    if (tok.access_token) return tok;
    if (tok.error !== "authorization_pending") throw new Error(tok.error_description || tok.error);
  }
  throw new Error("Timeout waiting for auth");
}

async function main() {
  const fabricTok = await deviceFlow("https://api.fabric.microsoft.com/.default", "FABRIC TOKEN");
  console.log("Got fabric token");

  const storageTok = await deviceFlow("https://storage.azure.com/.default", "STORAGE TOKEN");
  console.log("Got storage token");

  const tokens = {
    fabric: fabricTok.access_token,
    storage: storageTok.access_token,
    refresh: fabricTok.refresh_token || "",
    expiresAt: Date.now() + fabricTok.expires_in * 1000,
  };
  writeFileSync(".fabrictoken", JSON.stringify(tokens, null, 2));
  console.log("\nTokens saved to .fabrictoken");
  console.log("Expires: " + new Date(tokens.expiresAt).toLocaleTimeString());
}

main().catch(console.error);
