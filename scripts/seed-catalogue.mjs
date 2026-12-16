#!/usr/bin/env node
// Loads the starter catalogue (seed/catalogue/catalogue.json) into the shop.
//
//   node scripts/seed-catalogue.mjs --local     the local dev database and picture store
//   node scripts/seed-catalogue.mjs --remote    production (run by the "Starter catalogue" workflow)
//   node scripts/seed-catalogue.mjs --sql       only print the SQL
//
// Safe to run more than once:
// - every product gets one version (price, MRP, stock 5) and is published;
// - a product whose uid or web address already exists is not added again, and only a starter
//   product the owner has never touched (still a draft, never saved in /admin, no versions) gets
//   its version and is published, so the owner's own products and edits are never changed;
// - photos get a name made from their content, so uploading again just rewrites the same file;
// - a product's new photos replace its earlier starter photos (retiredImages) only while every
//   photo it has is a starter one, so photos the owner added are never touched;
// - photos are uploaded before the products that use them, so a product never points at a
//   missing picture.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "seed", "catalogue");
const BUCKET = "sri-vishnu-store-media";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATEGORIES = ["mobiles", "tablets", "smart-tvs", "audio-wearables", "refrigerators", "washing-machines", "air-conditioners", "kitchen-appliances", "accessories"];

const mode = process.argv.includes("--remote") ? "--remote" : process.argv.includes("--local") ? "--local" : process.argv.includes("--sql") ? "sql" : null;
if (!mode) {
  console.error("Usage: node scripts/seed-catalogue.mjs --local | --remote | --sql");
  process.exit(1);
}

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

/** Checks every entry against the same limits the database and the admin form use. */
export function validate(products, imageExists = () => true) {
  const problems = [];
  const slugs = new Set();
  for (const p of products) {
    const where = p.slug ?? "(no slug)";
    if (!SLUG.test(p.slug ?? "") || p.slug.length > 90) problems.push(`${where}: bad slug`);
    if (slugs.has(p.slug)) problems.push(`${where}: duplicate slug`);
    slugs.add(p.slug);
    if (!p.name || p.name.length > 120) problems.push(`${where}: name must be 1–120 characters`);
    if (!p.brand || p.brand.length > 40) problems.push(`${where}: brand must be 1–40 characters`);
    if (!CATEGORIES.includes(p.category)) problems.push(`${where}: unknown category ${p.category}`);
    if ((p.tagline ?? "").length > 160) problems.push(`${where}: tagline over 160 characters`);
    if ((p.description ?? "").length > 4000) problems.push(`${where}: description over 4000 characters`);
    if ((p.highlights ?? []).length > 12 || (p.highlights ?? []).some((h) => !h || h.length > 120)) problems.push(`${where}: highlights`);
    if ((p.specs ?? []).length > 40 || (p.specs ?? []).some(([l, v]) => !l || l.length > 40 || !v || v.length > 120)) problems.push(`${where}: specs`);
    // No photo at all is allowed (the store says "Photo coming soon"): better than a photo of the wrong model.
    if ((p.images ?? []).length > 8) problems.push(`${where}: at most 8 images`);
    const versions = p.versions ?? [];
    if (versions.length !== 1) problems.push(`${where}: needs exactly one version`);
    for (const v of versions) {
      if (!v.label || v.label.length > 60) problems.push(`${where}: version label must be 1–60 characters`);
      if (!Number.isInteger(v.mrp) || !Number.isInteger(v.price) || v.price < 1 || v.price > v.mrp || v.mrp > 1_000_000) {
        problems.push(`${where}: version needs whole-rupee prices with 0 < price ≤ MRP ≤ 10,00,000`);
      }
    }
    if ((p.retiredImages ?? []).some((src) => !/^\/media\/[0-9a-f]{32}\.jpg$/.test(src))) problems.push(`${where}: bad retiredImages`);
    for (const [file, alt] of p.images ?? []) {
      if (!/^[a-z0-9-]+\.jpg$/.test(file) || !imageExists(file)) problems.push(`${where}: missing image ${file}`);
      if ((alt ?? "").length > 120) problems.push(`${where}: alt text over 120 characters`);
    }
  }
  return problems;
}

/** A picture's storage name: 32 hex characters from its content, as the media route expects. */
export const keyFor = (bytes) => `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.jpg`;

/**
 * The kind of a starter product inside its category (products.kind), by the same rule migration
 * 0017 used for products already in the database. The owner can change it in admin.
 */
export function kindOf(p) {
  const text = `${p.name} ${p.tagline ?? ""}`.toLowerCase();
  if (p.category === "audio-wearables") return text.includes("watch") ? "smartwatches" : "audio";
  if (p.category === "kitchen-appliances" && text.includes("air fryer")) return "air-fryers";
  return "";
}

/** Stock each starter version gets; the owner corrects it in /admin → Stock. */
export const STARTER_STOCK = 5;

/** The SQL for the whole catalogue. Plain SQL, no JavaScript in the database. */
export function buildSql(products, keys, now) {
  const lines = ["-- Starter catalogue. Generated by scripts/seed-catalogue.mjs."];
  for (const p of products) {
    const uid = `starter-${p.slug}`;
    const highlights = JSON.stringify(p.highlights ?? []);
    const specs = JSON.stringify((p.specs ?? []).map(([label, value]) => ({ label, value })));
    lines.push(
      `INSERT INTO products (uid, slug, name, category_id, brand, tagline, description, highlights, specs, status, created_at, updated_at, kind)
SELECT ${q(uid)}, ${q(p.slug)}, ${q(p.name)}, c.id, ${q(p.brand)}, ${q(p.tagline ?? "")}, ${q(p.description ?? "")}, ${q(highlights)}, ${q(specs)}, 'draft', ${now}, ${now}, ${q(kindOf(p))}
FROM categories c WHERE c.slug = ${q(p.category)}
AND NOT EXISTS (SELECT 1 FROM products WHERE uid = ${q(uid)} OR slug = ${q(p.slug)});`,
      // Only when the product above was really added.
      `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT ${now}, NULL, 'product.created', NULL, NULL, ${q(JSON.stringify({ uid, slug: p.slug, status: "draft", source: "starter-catalogue" }))} WHERE changes() > 0;`,
    );
    // Corrected words reach starter products the owner has never saved in admin; anything the
    // owner wrote is never touched.
    const ownerSaved = `EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'product.updated' AND a.user_id IS NOT NULL AND json_extract(a.details, '$.id') = products.id)`;
    lines.push(
      `UPDATE products SET tagline = ${q(p.tagline ?? "")}, description = ${q(p.description ?? "")}, highlights = ${q(highlights)}, specs = ${q(specs)}
WHERE uid = ${q(uid)} AND (tagline <> ${q(p.tagline ?? "")} OR description <> ${q(p.description ?? "")} OR highlights <> ${q(highlights)} OR specs <> ${q(specs)}) AND NOT ${ownerSaved};`,
      `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT ${now}, NULL, 'product.updated', NULL, NULL, ${q(JSON.stringify({ uid, text: "starter words corrected", source: "starter-catalogue" }))} WHERE changes() > 0;`,
    );
    const srcs = (p.images ?? []).map(([file]) => `/media/${keys[file]}`);
    const retired = p.retiredImages ?? [];
    const product = `(SELECT id FROM products WHERE uid = ${q(uid)})`;
    // Every photo the product has is a starter one (old or new): the owner has added none.
    const known = [...srcs, ...retired];
    const onlyStarter = known.length ? `NOT EXISTS (SELECT 1 FROM product_images WHERE product_id = ${product} AND src NOT IN (${known.map(q).join(", ")}))` : "0";
    (p.images ?? []).forEach(([, alt], i) => {
      lines.push(
        `INSERT INTO product_images (product_id, colour_id, src, alt, position)
SELECT id, NULL, ${q(srcs[i])}, ${q(alt ?? "")}, ${i} FROM products WHERE uid = ${q(uid)}
AND NOT EXISTS (SELECT 1 FROM product_images WHERE product_id = ${product} AND src = ${q(srcs[i])}) AND ${onlyStarter};`,
      );
    });
    if (retired.length) {
      lines.push(
        `DELETE FROM product_images WHERE product_id = ${product} AND src IN (${retired.map(q).join(", ")}) AND ${onlyStarter};`,
        `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT ${now}, NULL, 'product.updated', NULL, NULL, ${q(JSON.stringify({ uid, photos: "starter photos replaced", source: "starter-catalogue" }))} WHERE changes() > 0;`,
      );
    }
    // A starter product the owner has never touched: still a draft, never saved (updated_at is the
    // seed's created_at) and without versions. Only such a product gets the price and goes live.
    const [v] = p.versions;
    const untouched = `p.uid = ${q(uid)} AND p.status = 'draft' AND p.updated_at = p.created_at AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = p.id)`;
    const version = { label: v.label, mrpPaise: v.mrp * 100, pricePaise: v.price * 100, stock: STARTER_STOCK };
    lines.push(
      // stock_checked 0: the stock is a placeholder until the owner sets or confirms it.
      // A researched MRP is not shown with a discount until the owner checks it (mrp_checked = 0).
      `INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked, mrp_checked, position, is_active, updated_at)
SELECT p.id, ${q(v.label)}, ${version.mrpPaise}, ${version.pricePaise}, ${STARTER_STOCK}, 0, 0, 0, 1, ${now} FROM products p WHERE ${untouched};`,
      `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT ${now}, NULL, 'product.updated', NULL, NULL, ${q(JSON.stringify({ uid, version, status: ["draft", "published"], source: "starter-catalogue" }))} WHERE changes() > 0;`,
      // Publish only when the one version is the one added above, so nothing the owner did is overridden.
      `UPDATE products SET status = 'published' WHERE uid = ${q(uid)} AND status = 'draft' AND updated_at = created_at
AND (SELECT COUNT(*) FROM product_variants WHERE product_id = products.id) = 1
AND EXISTS (SELECT 1 FROM product_variants WHERE product_id = products.id AND label = ${q(v.label)} AND mrp_paise = ${version.mrpPaise} AND price_paise = ${version.pricePaise});`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function wrangler(args) {
  const bin = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
  const result = spawnSync(process.execPath, [bin, ...args], { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    console.error(`::error::wrangler ${args.slice(0, 3).join(" ")} failed.`);
    process.exit(1);
  }
  return result.stdout;
}

const { products } = JSON.parse(readFileSync(path.join(DIR, "catalogue.json"), "utf8"));
const read = (file) => readFileSync(path.join(DIR, "images", file));
const problems = validate(products, (file) => {
  try {
    read(file);
    return true;
  } catch {
    return false;
  }
});
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const files = [...new Set(products.flatMap((p) => (p.images ?? []).map(([file]) => file)))];
const keys = Object.fromEntries(files.map((file) => [file, keyFor(read(file))]));
const sql = buildSql(products, keys, Date.now());

if (mode === "sql") {
  // No process.exit here: it would cut off a long SQL text still being written to a pipe.
  process.stdout.write(sql);
} else {
  console.log(`Uploading ${files.length} photos to ${BUCKET} (${mode.slice(2)})…`);
  for (const file of files) {
    wrangler(["r2", "object", "put", `${BUCKET}/${keys[file]}`, `--file=${path.join(DIR, "images", file)}`, "--content-type=image/jpeg", "--cache-control=public, max-age=31536000, immutable", mode]);
  }
  const sqlFile = path.join(mkdtempSync(path.join(tmpdir(), "catalogue-")), "catalogue.sql");
  writeFileSync(sqlFile, sql);
  console.log(`Adding and pricing ${products.length} products…`);
  console.log(wrangler(["d1", "execute", "DB", mode, `--file=${sqlFile}`, "--yes"]));
  console.log(`Done. Check prices in /admin → Products and stock (set to ${STARTER_STOCK} each) in /admin → Stock.`);
}
