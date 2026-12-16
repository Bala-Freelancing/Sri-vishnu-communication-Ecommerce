import { Hono } from "hono";
import { categoryTypes, KIND_REQUIRED, type Category, type ProductKind } from "../../shared/catalogue";
import { createProductSchema, spotlightProblem, updateProductSchema, type AdminProduct, type ProductRow } from "../../shared/products";
import { AppError } from "../lib/errors";
import { conflict, diff, isUniqueViolation, notFound } from "../lib/db";
import { audit, auditIfChanged, idParam, nextStamp } from "../lib/route";
import { assertUploaded, releaseUnused } from "../lib/media";
import { requireAuth, validate } from "../middleware";
import { getAdminProduct, listProductRows, variantChanges } from "../services/admin-products";
import { listCategories } from "../services/catalogue";
import type { AppEnv } from "../types";

export const productRoutes = new Hono<AppEnv>();
productRoutes.use("*", requireAuth);

const fieldError = (status: 400 | 409, field: string, message: string) => new AppError(status, status === 409 ? "CONFLICT" : "VALIDATION", message, { fields: { [field]: [message] } });

/** The category must exist, and a kind must belong to it (Smartwatches only in Audio & wearables). */
async function assertCategory(db: D1Database, id: number, kind: ProductKind = "", kindSent = false) {
  const row = await db.prepare("SELECT slug FROM categories WHERE id = ?1").bind(id).first<{ slug: string }>();
  if (!row) throw fieldError(400, "categoryId", "Choose a category from the list");
  const kinds = categoryTypes(row.slug);
  if (kind && !kinds.some((t) => t.slug === kind)) throw fieldError(400, "kind", "This kind does not belong to the chosen category");
  // Only a form that has the Kind field is held to it, so an older admin page can still save.
  if (!kind && kindSent && KIND_REQUIRED.includes(row.slug)) throw fieldError(400, "kind", `Choose ${kinds.map((t) => t.name).join(" or ")}`);
}

/** A rename that collides with another version or colour, caught by the UNIQUE index. */
function mapUnique(err: unknown): never {
  if (isUniqueViolation(err, "product_variants.label")) throw fieldError(400, "variants", "Each version needs a different name");
  if (isUniqueViolation(err, "product_colours.name")) throw fieldError(400, "colours", "Each colour needs a different name");
  throw err;
}

// Variants and colours go in with json_each, so one save is a handful of statements however many rows.
// `product` is an SQL expression for the product id (a bound ?1, or a lookup by uid before the id is known).
const insertVariants = (product: string) => `INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, updated_at, mrp_checked)
  SELECT ${product}, json_extract(value, '$.label'), json_extract(value, '$.mrpPaise'), json_extract(value, '$.pricePaise'), json_extract(value, '$.stock'), CAST(key AS INTEGER), ?3,
         CASE WHEN json_extract(value, '$.mrpChecked') = 0 THEN 0 ELSE 1 END
  FROM json_each(?2) WHERE json_extract(value, '$.id') IS NULL`;
const insertColours = (product: string) => `INSERT INTO product_colours (product_id, name, swatch, position)
  SELECT ${product}, json_extract(value, '$.name'), json_extract(value, '$.swatch'), CAST(key AS INTEGER)
  FROM json_each(?2) WHERE json_extract(value, '$.id') IS NULL`;
// Photos are stored as "/media/<key>"; ?2 is their JSON list.
const insertImages = (product: string) => `INSERT INTO product_images (product_id, colour_id, src, alt, position)
  SELECT ${product}, NULL, '/media/' || json_extract(value, '$.key'), json_extract(value, '$.alt'), CAST(key AS INTEGER)
  FROM json_each(?2)`;
const BY_ID = "?1";
const BY_UID = "(SELECT id FROM products WHERE uid = ?1)";

productRoutes.get("/categories", async (c) => c.json<Category[]>(await listCategories(c.env.DB)));

productRoutes.get("/", async (c) => {
  const category = Number(c.req.query("category"));
  const status = c.req.query("status");
  const rows = await listProductRows(c.env.DB, {
    q: (c.req.query("q") ?? "").trim().slice(0, 60) || undefined,
    categoryId: Number.isSafeInteger(category) && category > 0 ? category : undefined,
    status: status === "draft" || status === "published" ? status : undefined,
  });
  return c.json<ProductRow[]>(rows);
});

productRoutes.get("/:id", async (c) => {
  const product = await getAdminProduct(c.env.DB, { id: idParam(c) });
  if (!product) throw notFound("Product");
  return c.json<AdminProduct>(product);
});


productRoutes.post("/", validate("json", createProductSchema), async (c) => {
  const input = c.req.valid("json");
  const db = c.env.DB;
  const existing = await getAdminProduct(db, { uid: input.uid });
  if (existing) return c.json<AdminProduct>(existing, 200);
  const kind = input.kind ?? "";
  await assertCategory(db, input.categoryId, kind, input.kind !== undefined);
  const spotlight = spotlightProblem(input);
  if (spotlight) throw new AppError(400, "VALIDATION", spotlight, { fields: { spotlightUntil: [spotlight] } });
  const images = input.images ?? [];
  await assertUploaded(c, images.map((i) => i.key), "images");

  const now = Date.now();
  const variants = JSON.stringify(input.variants);
  const colours = JSON.stringify(input.colours);
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO products (uid, slug, name, category_id, brand, tagline, description, highlights, specs, status, spotlight_from, spotlight_until, created_at, updated_at, kind)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?12, ?13, ?11, ?11, ?14)`,
        )
        .bind(
          input.uid, input.slug, input.name, input.categoryId, input.brand, input.tagline, input.description, JSON.stringify(input.highlights), JSON.stringify(input.specs), input.status, now,
          input.spotlightFrom ?? null, input.spotlightUntil ?? null, kind,
        ),
      db.prepare(insertVariants(BY_UID)).bind(input.uid, variants, now),
      db.prepare(insertColours(BY_UID)).bind(input.uid, colours),
      db.prepare(insertImages(BY_UID)).bind(input.uid, JSON.stringify(images)),
      audit(c, "product.created", { uid: input.uid, slug: input.slug, name: input.name, status: input.status, versions: input.variants.length, colours: input.colours.length, photos: images.length }),
    ]);
  } catch (err) {
    // The same form saved twice at the same moment: the second one gets the first result.
    if (isUniqueViolation(err, "products.uid")) return c.json<AdminProduct>((await getAdminProduct(db, { uid: input.uid }))!, 200);
    if (isUniqueViolation(err, "products.slug")) throw fieldError(409, "slug", "Another product already uses this web address");
    mapUnique(err);
  }
  return c.json<AdminProduct>((await getAdminProduct(db, { uid: input.uid }))!, 201);
});

productRoutes.put("/:id", validate("json", updateProductSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getAdminProduct(db, { id });
  if (!before) throw notFound("Product");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  // An older admin page sends no kind: keep the saved one while the category stays the same.
  const kind: ProductKind = input.kind ?? (input.categoryId === before.categoryId ? before.kind : "");
  await assertCategory(db, input.categoryId, kind, input.kind !== undefined);

  // Versions and colours the form names must still exist: if not, another tab changed them.
  const variantIds = new Set(before.variants.map((v) => v.id));
  const colourIds = new Set(before.colours.map((x) => x.id));
  if (input.variants.some((v) => v.id !== null && !variantIds.has(v.id)) || input.colours.some((x) => x.id !== null && !colourIds.has(x.id))) throw conflict();
  // Only photos not already on the product need checking in the bucket.
  const beforeKeys = new Set(before.images.map((i) => i.key));
  if (input.images) await assertUploaded(c, input.images.filter((i) => !beforeKeys.has(i.key)).map((i) => i.key), "images");

  const stamp = nextStamp(before.updatedAt);
  const variants = JSON.stringify(input.variants);
  const colours = JSON.stringify(input.colours);
  // Every statement after the first only acts if this save won the race (its stamp is on the product).
  // ?1 is the product id; the stamp is ?2, or ?3 in the two insert statements, whose ?2 is the JSON.
  const won = "EXISTS (SELECT 1 FROM products WHERE id = ?1 AND updated_at = ?2)";
  const wonAt3 = "EXISTS (SELECT 1 FROM products WHERE id = ?1 AND updated_at = ?3)";
  const keepVariants = "SELECT json_extract(value, '$.id') FROM json_each(?3) WHERE json_extract(value, '$.id') IS NOT NULL";
  const keepColours = "SELECT json_extract(value, '$.id') FROM json_each(?3) WHERE json_extract(value, '$.id') IS NOT NULL";

  const after = {
    name: input.name,
    categoryId: input.categoryId,
    kind,
    brand: input.brand,
    tagline: input.tagline,
    description: input.description,
    highlights: JSON.stringify(input.highlights),
    specs: JSON.stringify(input.specs),
    status: input.status,
    spotlightFrom: input.spotlightFrom === undefined ? before.spotlightFrom : input.spotlightFrom,
    spotlightUntil: input.spotlightUntil === undefined ? before.spotlightUntil : input.spotlightUntil,
  };
  const beforeFields = {
    name: before.name, categoryId: before.categoryId, kind: before.kind, brand: before.brand, tagline: before.tagline, description: before.description,
    highlights: JSON.stringify(before.highlights), specs: JSON.stringify(before.specs), status: before.status,
    spotlightFrom: before.spotlightFrom, spotlightUntil: before.spotlightUntil,
  };
  const spotlight = spotlightProblem(after);
  if (spotlight) throw new AppError(400, "VALIDATION", spotlight, { fields: { spotlightUntil: [spotlight] } });
  const colourNames = (list: { name: string }[]) => list.map((x) => x.name).sort();

  let results: D1Result[];
  try {
    results = await db.batch([
      db
        .prepare(
          `UPDATE products SET name = ?1, category_id = ?2, brand = ?3, tagline = ?4, description = ?5, highlights = ?6, specs = ?7, status = ?8, updated_at = ?9,
             spotlight_from = ?12, spotlight_until = ?13, kind = ?14
           WHERE id = ?10 AND updated_at = ?11`,
        )
        .bind(after.name, after.categoryId, after.brand, after.tagline, after.description, after.highlights, after.specs, after.status, stamp, id, input.updatedAt, after.spotlightFrom, after.spotlightUntil, after.kind),
      auditIfChanged(c, "product.updated", {
        id,
        slug: before.slug,
        changes: diff(beforeFields, after),
        variants: variantChanges(before.variants, input.variants),
        colours: { before: colourNames(before.colours), after: colourNames(input.colours) },
        ...(input.images && { photos: { before: before.images.map((i) => i.key), after: input.images.map((i) => i.key) } }),
      }),
      // Removed versions are kept (hidden), with a label that frees the name for a new version.
      db
        .prepare(
          `UPDATE product_variants SET is_active = 0, label = substr(label, 1, 40) || ' [removed ' || id || ']', updated_at = ?2
           WHERE product_id = ?1 AND is_active = 1 AND id NOT IN (${keepVariants}) AND ${won}`,
        )
        .bind(id, stamp, variants),
      db
        .prepare(
          `UPDATE product_variants SET label = j.label, mrp_paise = j.mrp, price_paise = j.price, stock = j.stock, stock_checked = CASE WHEN product_variants.stock <> j.stock THEN 1 ELSE product_variants.stock_checked END,
               -- Ticked or unticked on the form wins; from an older form, typing a new MRP or price counts as checking it.
               mrp_checked = CASE WHEN j.checked IS NOT NULL THEN j.checked WHEN product_variants.mrp_paise <> j.mrp OR product_variants.price_paise <> j.price THEN 1 ELSE product_variants.mrp_checked END,
               position = j.pos, updated_at = ?2
           FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.label') AS label, json_extract(value, '$.mrpPaise') AS mrp,
                        json_extract(value, '$.pricePaise') AS price, json_extract(value, '$.stock') AS stock, CAST(key AS INTEGER) AS pos,
                        json_extract(value, '$.mrpChecked') AS checked FROM json_each(?3)) AS j
           WHERE product_variants.id = j.id AND product_variants.product_id = ?1 AND ${won}`,
        )
        .bind(id, stamp, variants),
      db.prepare(`${insertVariants(BY_ID)} AND ${wonAt3}`).bind(id, variants, stamp),
      db
        .prepare(`UPDATE product_images SET colour_id = NULL WHERE colour_id IN (SELECT id FROM product_colours WHERE product_id = ?1 AND id NOT IN (${keepColours})) AND ${won}`)
        .bind(id, stamp, colours),
      db.prepare(`DELETE FROM product_colours WHERE product_id = ?1 AND id NOT IN (${keepColours}) AND ${won}`).bind(id, stamp, colours),
      db
        .prepare(
          `UPDATE product_colours SET name = j.name, swatch = j.swatch, position = j.pos
           FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.name') AS name, json_extract(value, '$.swatch') AS swatch, CAST(key AS INTEGER) AS pos FROM json_each(?3)) AS j
           WHERE product_colours.id = j.id AND product_colours.product_id = ?1 AND ${won}`,
        )
        .bind(id, stamp, colours),
      db.prepare(`${insertColours(BY_ID)} AND ${wonAt3}`).bind(id, colours, stamp),
      // Photos are replaced as a list (order matters), only when the form sent them.
      ...(input.images
        ? [
            db.prepare(`DELETE FROM product_images WHERE product_id = ?1 AND ${won}`).bind(id, stamp),
            db.prepare(`${insertImages(BY_ID)} WHERE ${wonAt3}`).bind(id, JSON.stringify(input.images), stamp),
          ]
        : []),
    ]);
  } catch (err) {
    mapUnique(err);
  }
  if (!results[0]?.meta.changes) throw conflict();
  if (input.images) {
    const kept = new Set(input.images.map((i) => i.key));
    await releaseUnused(c, before.images.map((i) => i.key).filter((k) => !kept.has(k)));
  }
  return c.json<AdminProduct>((await getAdminProduct(db, { id }))!);
});
