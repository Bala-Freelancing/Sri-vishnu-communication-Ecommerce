#!/usr/bin/env node
// CI helper: removes the R2 bucket binding from wrangler.jsonc for this run only.
// Used when R2 is not switched on for the Cloudflare account yet, so the rest of
// the site still deploys. The Worker then answers "storage is not switched on".
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "wrangler.jsonc");
const before = readFileSync(CONFIG, "utf8");
const after = before.replace(/(?:[ \t]*\/\/[^\n]*\n)*[ \t]*"r2_buckets"\s*:\s*\[[\s\S]*?\],?[ \t]*\n\s*\n?/, "");
if (after === before || after.includes("r2_buckets")) {
  console.error("::error::Could not remove the r2_buckets block from wrangler.jsonc.");
  process.exit(1);
}
writeFileSync(CONFIG, after);
console.log("Removed the R2 binding for this deploy.");
