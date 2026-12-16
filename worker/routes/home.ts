import { Hono } from "hono";
import { newArrivalsSchema, spotlightSetSchema, type HomePick, type ProductOption } from "../../shared/home";
import { spotlightProblem } from "../../shared/products";
import { AppError } from "../lib/errors";
import { conflict, notFound } from "../lib/db";
import { audit, auditIfChanged, idParam, nextStamp } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import type { AppEnv } from "../types";

/** Home page controls in admin: the New arrivals row and the moving banner (spotlight). */
export const homeRoutes = new Hono<AppEnv>();
homeRoutes.use("*", requireAuth);

const PICK_SELECT = `SELECT p.id, p.name, p.brand, p.status, p.spotlight_from, p.spotlight_until, p.updated_at,
         (SELECT MIN(price_paise) FROM product_variants WHERE product_id = p.id AND is_active = 1) AS price_paise,
         (SELECT src FROM product_images WHERE product_id = p.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS image_src
    FROM products p`;

interface PickRow {
  id: number;
  name: string;
  brand: string;
  status: "draft" | "published";
  spotlight_from: number | null;
  spotlight_until: number | null;
  updated_at: number;
  price_paise: number | null;
  image_src: string | null;
}

const toPick = (r: PickRow): HomePick => ({
  id: r.id,
  name: r.name,
  brand: r.brand.trim(),
  status: r.status,
  imageSrc: r.image_src ?? "",
  pricePaise: r.price_paise,
  spotlightFrom: r.spotlight_from,
  spotlightUntil: r.spotlight_until,
  updatedAt: r.updated_at,
});

const invalid = (field: string, message: string) => new AppError(400, "VALIDATION", message, { fields: { [field]: [message] } });

async function pickedNewArrivals(db: D1Database): Promise<HomePick[]> {
  const { results } = await db.prepare(`${PICK_SELECT} WHERE p.new_arrival_position IS NOT NULL ORDER BY p.new_arrival_position, p.id`).all<PickRow>();
  return results.map(toPick);
}

// Published products for the "add a product" lists, newest first.
homeRoutes.get("/product-options", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, name, brand, slug FROM products WHERE status = 'published' ORDER BY created_at DESC, id DESC LIMIT 1000").all<ProductOption>();
  return c.json<ProductOption[]>(results.map((r) => ({ ...r, brand: r.brand.trim() })));
});

homeRoutes.get("/new-arrivals", async (c) => c.json<HomePick[]>(await pickedNewArrivals(c.env.DB)));

homeRoutes.put("/new-arrivals", validate("json", newArrivalsSchema), async (c) => {
  const { ids, expected } = c.req.valid("json");
  const db = c.env.DB;
  const current = (await pickedNewArrivals(db)).map((p) => p.id);
  // Another tab changed the row since this page loaded: reload rather than overwrite.
  if (current.length !== expected.length || current.some((id, i) => id !== expected[i])) throw conflict();
  const added = ids.filter((id) => !current.includes(id));
  if (added.length) {
    const { results } = await db
      .prepare("SELECT id FROM products WHERE status = 'published' AND id IN (SELECT value FROM json_each(?1))")
      .bind(JSON.stringify(added))
      .all<{ id: number }>();
    if (results.length !== added.length) throw invalid("ids", "Pick published products only");
  }
  await db.batch([
    db.prepare("UPDATE products SET new_arrival_position = NULL WHERE new_arrival_position IS NOT NULL"),
    db
      .prepare("UPDATE products SET new_arrival_position = (SELECT CAST(key AS INTEGER) + 1 FROM json_each(?1) WHERE value = products.id) WHERE id IN (SELECT value FROM json_each(?1))")
      .bind(JSON.stringify(ids)),
    audit(c, "home.new_arrivals_updated", { before: current, after: ids }),
  ]);
  return c.json<HomePick[]>(await pickedNewArrivals(db));
});

// Every product with a spotlight window, ended ones included, so the owner can see and clear them.
homeRoutes.get("/spotlight", async (c) => {
  const { results } = await c.env.DB.prepare(`${PICK_SELECT} WHERE p.spotlight_from IS NOT NULL ORDER BY p.spotlight_from, p.id LIMIT 100`).all<PickRow>();
  return c.json<HomePick[]>(results.map(toPick));
});

homeRoutes.put("/spotlight/:id", validate("json", spotlightSetSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const problem = spotlightProblem(input);
  if (problem) throw invalid("spotlightUntil", problem);
  const before = await db.prepare(`${PICK_SELECT} WHERE p.id = ?1`).bind(id).first<PickRow>();
  if (!before) throw notFound("Product");
  if (before.updated_at !== input.updatedAt) throw conflict();
  if (input.spotlightFrom !== null && before.status !== "published") throw invalid("productId", "Publish the product before putting it in the banner");
  const stamp = nextStamp(before.updated_at);
  const [update] = await db.batch([
    db
      .prepare("UPDATE products SET spotlight_from = ?1, spotlight_until = ?2, updated_at = ?3 WHERE id = ?4 AND updated_at = ?5")
      .bind(input.spotlightFrom, input.spotlightUntil, stamp, id, input.updatedAt),
    auditIfChanged(c, "product.updated", {
      id,
      changes: { spotlightFrom: [before.spotlight_from, input.spotlightFrom], spotlightUntil: [before.spotlight_until, input.spotlightUntil] },
    }),
  ]);
  if (!update?.meta.changes) throw conflict();
  return c.json<HomePick>(toPick((await db.prepare(`${PICK_SELECT} WHERE p.id = ?1`).bind(id).first<PickRow>())!));
});
