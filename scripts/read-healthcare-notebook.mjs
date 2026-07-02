import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

async function getNotebook(nbId, name) {
  const u = new URL(`https://api.fabric.microsoft.com/v1/workspaces/${wsId}/notebooks/${nbId}/definition?format=ipynb`);
  return new Promise((resolve) => {
    https.get(u, { headers: { Authorization: `Bearer ${t.fabric}` } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        console.log(`=== ${name} (${nbId}) ===`);
        console.log(`Status: ${res.statusCode}`);
        const obj = JSON.parse(d);
        // Print structure
        console.log("Keys:", Object.keys(obj));
        if (obj.definition) {
          console.log("Definition keys:", Object.keys(obj.definition));
          console.log("Parts count:", obj.definition.parts?.length);
          if (obj.definition.parts?.length > 0) {
            const part = obj.definition.parts[0];
            console.log("Part path:", part.path);
            console.log("Part payloadType:", part.payloadType);
            console.log("Part payload length:", part.payload?.length);
            
            if (part.path === "notebook-content.ipynb" && part.payload) {
              const decoded = Buffer.from(part.payload, "base64").toString("utf-8");
              const nb = JSON.parse(decoded);
              writeFileSync(`${name}.ipynb`, JSON.stringify(nb, null, 2));
              console.log(`Saved to ${name}.ipynb`);
              console.log(`Cells: ${nb.cells?.length}`);
              for (let i = 0; i < Math.min(nb.cells?.length || 0, 3); i++) {
                const cell = nb.cells[i];
                console.log(`\nCell ${i}: type=${cell.cell_type}, source length=${cell.source?.length}`);
                const src = (cell.source || []).join("").slice(0, 500);
                console.log(src);
              }
            }
          }
        } else {
          console.log("Raw:", JSON.stringify(obj).slice(0, 500));
        }
        resolve();
      });
    });
  });
}

async function main() {
  await getNotebook("e964ced8-495b-4196-bae0-d2baba128197", "bronze_silver_flatten");
}

main().catch(console.error);
