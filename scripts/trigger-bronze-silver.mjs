import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";
const nbId = "e964ced8-495b-4196-bae0-d2baba128197";

function api(method, path, body) {
  return new Promise((resolve) => {
    const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/${path}`);
    const opts = { hostname: u.hostname, path: u.pathname + u.search, method, headers: { Authorization: `Bearer ${t.fabric}`, "Content-Type": "application/json" } };
    const r = https.request(opts, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        try { resolve({ ok: res.statusCode < 400, status: res.statusCode, data: d ? JSON.parse(d) : null }); }
        catch { resolve({ ok: false, status: res.statusCode, raw: d.slice(0, 500) }); }
      });
    });
    r.on("error", (e) => resolve({ error: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  console.log("Triggering bronze_silver_flatten...");
  const r = await api("POST", `notebooks/${nbId}/jobs/instances?jobType=RunNotebook`, {});
  console.log(`Trigger: ${r.status}, id: ${r.data?.id || "none"}`);

  // Poll for status
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    const s = await api("GET", `notebooks/${nbId}/jobs/instances`);
    const latest = (s.data?.value || []).sort((a, b) => new Date(b.startTimeUtc) - new Date(a.startTimeUtc))[0];
    if (latest) {
      console.log(`  [${i * 15}s] Status: ${latest.status}`);
      if (latest.status === "Completed" || latest.status === "Failed") {
        if (latest.failureReason) {
          console.log(`  FAILURE: ${JSON.stringify(latest.failureReason).slice(0, 400)}`);
        }
        break;
      }
    }
  }
}

main().catch(console.error);
