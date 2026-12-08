// Fills the LOCAL database with a few sample products so the store can be seen while developing.
// It only ever touches the local database and refuses anything else.
//   npm run db:seed:local
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

if (process.argv.slice(2).some((a) => a === "--remote" || a === "--preview")) {
  console.error("This seed is for the local database only. Refusing to run.");
  process.exit(1);
}

const now = Date.now();
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
// [slug, name, category_id, tagline, variants [label, mrp, price, stock] in rupees, colours [name, swatch]]
const sample = [
  ["redmi-note-14-pro-5g", "Redmi Note 14 Pro 5G", 1, "200 MP camera, 120 Hz AMOLED", [["8 GB + 128 GB", 26999, 23999, 8], ["8 GB + 256 GB", 29999, 26999, 2]], [["Midnight Black", "#1d1d1f"], ["Coral Purple", "#8a5fd0"]]],
  ["redmi-13-5g", "Redmi 13 5G", 1, "Big battery, clean display", [["6 GB + 128 GB", 15999, 12999, 0]], [["Black Diamond", "#2b2b2e"]]],
  ["redmi-pad-2", "Redmi Pad 2", 2, "A big screen for everything", [["6 GB + 128 GB", 15999, 13999, 5]], []],
  ["xiaomi-smart-tv-a-43", "Xiaomi Smart TV A 43", 3, "Full HD, Google TV", [["43 inch", 28999, 24999, 3], ["50 inch", 38999, 33999, 1]], []],
  ["redmi-buds-6", "Redmi Buds 6", 4, "Noise cancelling earbuds", [["Standard", 3999, 2999, 20]], [["Black", "#1d1d1f"], ["White", "#f5f5f7"]]],
];

const sql = [];
for (const [slug, name, cat, tagline, variants, colours] of sample) {
  sql.push(
    `INSERT OR IGNORE INTO products (uid, slug, name, category_id, tagline, description, highlights, specs, status, created_at, updated_at)
     VALUES (${q(`seed-${slug}-0000`)}, ${q(slug)}, ${q(name)}, ${cat}, ${q(tagline)}, ${q("Sample product for development only.")},
     '["Sample highlight one","Sample highlight two"]', '[{"label":"Warranty","value":"1 year"}]', 'published', ${now}, ${now});`,
  );
  variants.forEach(([label, mrp, price, stock], i) =>
    sql.push(
      `INSERT OR IGNORE INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, updated_at)
       SELECT id, ${q(label)}, ${mrp * 100}, ${price * 100}, ${stock}, ${i}, ${now} FROM products WHERE slug = ${q(slug)};`,
    ),
  );
  colours.forEach(([cname, swatch], i) =>
    sql.push(
      `INSERT OR IGNORE INTO product_colours (product_id, name, swatch, position) SELECT id, ${q(cname)}, ${q(swatch)}, ${i} FROM products WHERE slug = ${q(slug)};`,
    ),
  );
}

const dir = mkdtempSync(path.join(tmpdir(), "store-seed-"));
const file = path.join(dir, "seed.sql");
writeFileSync(file, sql.join("\n"));
const run = spawnSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--file", file], { stdio: "inherit" });
rmSync(dir, { recursive: true, force: true });
process.exit(run.status ?? 1);
