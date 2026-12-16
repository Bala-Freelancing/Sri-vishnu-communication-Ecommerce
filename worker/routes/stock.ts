import { Hono } from "hono";
import { LOW_STOCK, STOCK_ROW_LIMIT, stockUpdateSchema, type StockReport, type StockRow, type StockSummary } from "../../shared/stock";
import { conflict, likePattern, notFound } from "../lib/db";
import { auditIfChanged, idParam, nextStamp } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import type { AppEnv } from "../types";

export const stockRoutes = new Hono<AppEnv>();
stockRoutes.use("*", requireAuth);

interface Row {
  id: number;
  product_id: number;
  name: string;
  category: string;
  status: "draft" | "published";
  label: string;
  price_paise: number;
  stock: number;
  stock_checked: number;
  updated_at: number;
}

const SELECT = `SELECT v.id, v.product_id, p.name, c.name AS category, p.status, v.label, v.price_paise, v.stock, v.stock_checked, v.updated_at
  FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id`;

const toRow = (r: Row): StockRow => ({
  variantId: r.id,
  productId: r.product_id,
  productName: r.name,
  categoryName: r.category,
  productStatus: r.status,
  label: r.label,
  pricePaise: r.price_paise,
  stock: r.stock,
  stockChecked: r.stock_checked === 1,
  updatedAt: r.updated_at,
});

stockRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const category = Number(c.req.query("category"));
  const level = c.req.query("level");

  const where = ["v.is_active = 1"];
  const binds: (string | number)[] = [];
  if (q) where.push(`(p.name LIKE ?${binds.push(likePattern(q))} ESCAPE '\\' OR v.label LIKE ?${binds.length} ESCAPE '\\')`);
  if (Number.isSafeInteger(category) && category > 0) where.push(`p.category_id = ?${binds.push(category)}`);
  if (level === "out") where.push("v.stock = 0");
  else if (level === "low") where.push(`v.stock BETWEEN 1 AND ${LOW_STOCK}`);
  else if (level === "in") where.push(`v.stock > ${LOW_STOCK}`);

  const [rows, summary] = await db.batch([
    db.prepare(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY v.stock, p.name, v.position LIMIT ${STOCK_ROW_LIMIT + 1}`).bind(...binds),
    // Totals are for the whole shop, whatever the filters.
    db.prepare(
      `SELECT COUNT(*) AS versions, COALESCE(SUM(stock = 0), 0) AS out, COALESCE(SUM(stock BETWEEN 1 AND ${LOW_STOCK}), 0) AS low,
              COALESCE(SUM(price_paise * stock), 0) AS value FROM product_variants WHERE is_active = 1`,
    ),
  ]);
  const found = rows!.results as unknown as Row[];
  const s = (summary!.results as unknown as { versions: number; out: number; low: number; value: number }[])[0]!;
  const totals: StockSummary = { versions: s.versions, outOfStock: s.out, lowStock: s.low, valuePaise: s.value };
  return c.json<StockReport>({ rows: found.slice(0, STOCK_ROW_LIMIT).map(toRow), summary: totals, truncated: found.length > STOCK_ROW_LIMIT });
});

/** Set the quantity of one version. */
stockRoutes.put("/:id", validate("json", stockUpdateSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await db.prepare(`${SELECT} WHERE v.id = ?1 AND v.is_active = 1`).bind(id).first<Row>();
  if (!before) throw notFound("Version");
  if (before.updated_at !== input.updatedAt) throw conflict();
  // The same number saved again only matters to confirm a placeholder count.
  if (before.stock === input.stock && before.stock_checked === 1) return c.json<StockRow>(toRow(before));

  const stamp = nextStamp(before.updated_at);
  const [update] = await db.batch([
    db.prepare("UPDATE product_variants SET stock = ?1, stock_checked = 1, updated_at = ?2 WHERE id = ?3 AND updated_at = ?4 AND is_active = 1").bind(input.stock, stamp, id, input.updatedAt),
    // The product changes too, so an edit form open on this product is told it is out of date
    // instead of silently putting the old quantity back.
    db.prepare("UPDATE products SET updated_at = MAX(updated_at + 1, ?1) WHERE id = ?2 AND changes() > 0").bind(stamp, before.product_id),
    auditIfChanged(c, "stock.updated", { variantId: id, productId: before.product_id, product: before.name, version: before.label, before: before.stock, after: input.stock, ...(before.stock_checked === 0 && { confirmed: true }) }),
  ]);
  if (!update?.meta.changes) throw conflict();
  return c.json<StockRow>(toRow((await db.prepare(`${SELECT} WHERE v.id = ?1`).bind(id).first<Row>())!));
});
