import * as https from "node:https";
import * as dns from "node:dns";
import { readFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function main() {
  await new Promise((resolve) => {
    dns.lookup("onelake.dfs.fabric.microsoft.com", (err, addr) => {
      console.log("DNS: " + (err ? "FAILED: " + err.message : addr));
      resolve();
    });
  });

  async function listTables(lakehouseId, label) {
    const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lakehouseId}/Tables?resource=filesystem&directory=Tables&recursive=true`);
    const items = await new Promise((resolve) => {
      https.get(u, { headers: { Authorization: "Bearer " + t.storage, "x-ms-version": "2024-08-04" } }, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => {
          if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
          else resolve(null);
        });
      });
    });
    
    if (items) {
      const tableNames = new Set();
      items.forEach(f => {
        const parts = f.name.split("/");
        if (parts.length >= 2 && parts[0] === "Tables") tableNames.add(parts[1]);
      });
      console.log(label + " tables (" + tableNames.size + "): " + [...tableNames].sort().join(", "));
    } else {
      console.log(label + ": no access");
    }
  }

  await listTables("3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "Bronze");
  await listTables("a8049819-1163-431c-a72a-d26d517746b8", "Gold");
}

main().catch(console.error);
