import * as https from "node:https";
import { readFileSync, writeFileSync } from "node:fs";

const t = JSON.parse(readFileSync(".fabrictoken", "utf-8"));
const wsId = "2d243036-626c-4e6a-86ac-c68f130c70f2";

// Search for .whl files in the environment storage
// In Fabric, environment libraries are stored in the workspace's lakehouse
const envId = "95a7a896-061e-44a5-a8aa-23d5ca3ce842";

// Try to find the whl files in the admin Lakehouse
const adminId = "cdcbbb94-8575-4448-85a5-6a8aca48b7f5";

async function searchFiles(lakehouseId, path, pattern) {
  const u = new URL(`https://onelake.dfs.fabric.microsoft.com/${wsId}/${lakehouseId}/${path}?resource=filesystem&recursive=true`);
  const items = await new Promise((resolve) => {
    https.get(u, { headers: { Authorization: `Bearer ${t.storage}`, "x-ms-version": "2024-08-04" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode < 400) resolve(JSON.parse(d).paths || []);
        else resolve(null);
      });
    });
  });

  if (!items) return null;
  
  const matches = items.filter((f) => f.name.endsWith(".whl"));
  return matches.map((f) => ({ name: f.name.split("/").pop(), path: f.name, size: f.contentLength }));
}

async function main() {
  console.log("Searching admin Lakehouse for .whl files...");
  let results = await searchFiles(adminId, "Files", ".whl");
  if (results) console.log(`Admin/Files: ${results.length} .whl files`);
  
  results = await searchFiles(adminId, "", ".whl");
  if (results) console.log(`Admin/: ${results.length} .whl files`);
  else console.log("Admin Lakehouse: no access or no whl files");

  // Also try the bronze Lakehouse Files
  console.log("\nSearching bronze Lakehouse...");
  results = await searchFiles("3b5ae5a7-398f-4c8a-9770-1fd0d07cabc0", "Files", ".whl");
  if (results) {
    console.log(`Bronze/Files: ${results.length} .whl files`);
    results.forEach((f) => console.log(`  ${f.name} (${(f.size / 1024).toFixed(1)}KB)`));
  } else {
    console.log("Bronze: no .whl files");
  }

  // Check default workspace storage location
  // Fabric environments store libraries in: workspace/.env/{envId}/
  console.log(`\nSearching workspace storage for env ${envId}...`);
  results = await searchFiles(wsId, `.env/${envId}`, ".whl");
  if (results && results.length > 0) {
    console.log(`Found ${results.length} .whl files:`);
    results.forEach((f) => console.log(`  ${f.name}`));
  } else if (results === null) {
    console.log("Workspace .env path: no access");
  } else {
    console.log("Workspace .env path: no .whl files found");
  }
  
  // Also look in .environment directory
  results = await searchFiles(wsId, `.environment/${envId}`, ".whl");
  if (results && results.length > 0) {
    console.log(`Found ${results.length} .whl files:`);
    results.forEach((f) => console.log(`  ${f.name}`));
  } else if (results === null) {
    console.log("Workspace .environment path: no access");
  } else {
    console.log("Workspace .environment path: no .whl files found");
  }
}

main();
