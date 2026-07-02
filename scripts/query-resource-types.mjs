import * as https from "node:https";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));

// Get resource type info by running SQL query against Gold SQL endpoint
const sqlEndpoint = "kancsrurd6me3hnpzw2lbhl42y-gyycillmmjve5bvmy2hrgddq6i.datawarehouse.fabric.microsoft.com";
const database = "Gold";

const query = encodeURIComponent("SELECT resourceType, count FROM [Gold].[dbo].[ResourceTypeCounts] ORDER BY count DESC");

async function main() {
  const body = JSON.stringify({ queries: [{ alias: "rt", query: "SELECT resourceType, count FROM dbo.ResourceTypeCounts ORDER BY count DESC" }] });

  const r = await new Promise((resolve) => {
    const req = https.request({
      hostname: sqlEndpoint,
      path: "/v1/workspaces/2d243036-626c-4e6a-86ac-c68f130c70f2/items/d990b758-e841-4a07-98a7-37802d2f9348/query",
      method: "POST",
      headers: { Authorization: "Bearer " + t.fabric, "Content-Type": "application/json" }
    }, (res) => {
      let d = ""; res.on("data", (c) => (d += c)); res.on("end", () => resolve({ status: res.statusCode, data: d }));
    });
    req.write(body);
    req.end();
  });
  console.log("Status: " + r.status);
  console.log("Response: " + r.data.slice(0, 2000));
}

main();
