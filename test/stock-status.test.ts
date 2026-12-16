import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_QTY, orderLimit } from "../shared/orders";
import type { StockRow } from "../shared/stock";
import { app } from "../worker/app";
import { call, createTestContext, createUser, login, ORIGIN, type TestContext } from "./helpers";

const ROOT = path.join(__dirname, "..");
let ctx: TestContext;
let cookie: string;
const now = Date.now();

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
async function product(uid: string, stock: number, checked: 0 | 1) {
  const k = ++n;
  const p = await ctx.env.DB.prepare(
    `INSERT INTO products (uid, slug, name, brand, category_id, status, created_at, updated_at, highlights, specs)
     VALUES (?1, ?2, ?3, 'Vivo', 1, 'published', ?4, ?4, '[]', '[]') RETURNING id`,
  )
    .bind(uid, `stock-product-${k}`, `Stock Phone ${k}`, now)
    .first<{ id: number }>();
  const v = await ctx.env.DB.prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked, position, is_active, updated_at) VALUES (?1, '8 GB', 2000000, 1800000, ?2, ?3, 0, 1, ?4) RETURNING id")
    .bind(p!.id, stock, checked, now)
    .first<{ id: number }>();
  return { id: p!.id, slug: `stock-product-${k}`, variantId: v!.id };
}
const page = async (slug: string) => (await app.request(`${ORIGIN}/products/${slug}`, {}, ctx.env)).text();
const stockRow = async (variantId: number) => ((await (await call(ctx.env, "/api/stock", { cookie })).json()) as { rows: StockRow[] }).rows.find((r) => r.variantId === variantId)!;

describe("order limits", () => {
  it("caps a confirmed count at the stock, and an unconfirmed one only at the request maximum", () => {
    expect(orderLimit(3, true)).toBe(3);
    expect(orderLimit(40, true)).toBe(MAX_QTY);
    expect(orderLimit(5, false)).toBe(MAX_QTY);
    expect(orderLimit(0, false)).toBe(0);
    expect(orderLimit(0, true)).toBe(0);
  });

  it("says why a cart line is limited: real stock versus the per-order maximum", async () => {
    const real = await product("limit-real", 2, 1);
    const placeholder = await product("limit-placeholder", 5, 0);
    // Two lines of the same version count together (6 + 6 is over the maximum of 10).
    const l = `${real.variantId}.0.4,${placeholder.variantId}.0.6,${placeholder.variantId}.0.6`;
    const res = await app.request(`${ORIGIN}/cart/data?l=${l}`, {}, ctx.env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lines: { variantId: number; limit: number; problem: string }[] };
    const a = body.lines.find((x) => x.variantId === real.variantId)!;
    const b = body.lines.filter((x) => x.variantId === placeholder.variantId).at(-1)!;
    expect(a.limit).toBe(2);
    expect(a.problem).toBe("Only 2 left.");
    expect(b.limit).toBe(MAX_QTY);
    expect(b.problem).toBe(`Up to ${MAX_QTY} per order here.`);
  });
});

describe("placeholder stock", () => {
  it("says 'Check showroom availability' instead of a placeholder count, and still sells within it", async () => {
    const p = await product("starter-placeholder-phone", 5, 0);
    const html = await page(p.slug);
    expect(html).toContain('class="stock stock-ask">Check showroom availability');
    expect(html).not.toContain("5 in stock");
    // Search engines are told nothing about availability.
    expect(html).not.toContain("schema.org/InStock");
    // It can still be ordered: an unconfirmed count is not a real limit, so the request
    // maximum (10) applies and the shop confirms stock when it calls.
    const order = await (await app.request(`${ORIGIN}/order?variant=${p.variantId}&qty=9`, {}, ctx.env)).text();
    expect(order).toMatch(/<option value="9" selected="">9<\/option>/);
    expect(order).not.toContain('<option value="11"');
    // And it is not "In stock" for the confirmed-stock filter, though its card offers it.
    const list = await (await app.request(`${ORIGIN}/products?stock=in`, {}, ctx.env)).text();
    expect(list).not.toContain(`href="/products/${p.slug}"`);
    const all = await (await app.request(`${ORIGIN}/products`, {}, ctx.env)).text();
    expect(all).toContain(`href="/products/${p.slug}"`);
  });

  it("shows the count once the owner confirms it on the Stock page, with an audit row", async () => {
    const p = await product("starter-confirm-phone", 5, 0);
    const row = await stockRow(p.variantId);
    expect(row.stockChecked).toBe(false);
    const res = await call(ctx.env, `/api/stock/${p.variantId}`, { method: "PUT", cookie, body: { stock: 5, updatedAt: row.updatedAt } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as StockRow).stockChecked).toBe(true);
    const html = await page(p.slug);
    expect(html).toContain("5 in stock");
    expect(html).toContain("schema.org/InStock");
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'stock.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(audit!.details)).toMatchObject({ variantId: p.variantId, before: 5, after: 5, confirmed: true });
    // Saving the same confirmed number again changes nothing and writes nothing.
    const again = await stockRow(p.variantId);
    await call(ctx.env, `/api/stock/${p.variantId}`, { method: "PUT", cookie, body: { stock: 5, updatedAt: again.updatedAt } });
    const count = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'stock.updated'").first<{ n: number }>();
    expect(count!.n).toBe(1);
  });

  it("counts a new number from the Stock page or the product form as real, but not an unrelated product save", async () => {
    const a = await product("starter-new-number", 5, 0);
    const row = await stockRow(a.variantId);
    await call(ctx.env, `/api/stock/${a.variantId}`, { method: "PUT", cookie, body: { stock: 2, updatedAt: row.updatedAt } });
    expect(await page(a.slug)).toContain("Only 2 left");

    const b = await product("starter-saved-product", 5, 0);
    const detail = (await (await call(ctx.env, `/api/products/${b.id}`, { cookie })).json()) as Record<string, unknown> & { updatedAt: number; variants: { id: number; label: string; mrpPaise: number; pricePaise: number; stock: number }[] };
    const { id: _id, slug: _slug, images: _images, ...rest } = detail as Record<string, unknown>;
    // Saving the name or description with the count untouched keeps it a placeholder.
    const save = await call(ctx.env, `/api/products/${b.id}`, { method: "PUT", cookie, body: { ...rest, images: undefined, name: "Renamed phone" } });
    expect(save.status).toBe(200);
    expect(await page(b.slug)).toContain("Check showroom availability");
    // Typing a new count on the product form is an intentional stock update.
    const fresh = (await (await call(ctx.env, `/api/products/${b.id}`, { cookie })).json()) as Record<string, unknown> & { variants: { stock: number }[] };
    const { id: _i, slug: _s, images: _im, ...body } = fresh as Record<string, unknown> & { variants: { stock: number }[] };
    body.variants = fresh.variants.map((v) => ({ ...v, stock: 3 }));
    expect((await call(ctx.env, `/api/products/${b.id}`, { method: "PUT", cookie, body: { ...body, images: undefined } })).status).toBe(200);
    expect(await page(b.slug)).toContain("Only 3 left");
  });

  it("tells search engines nothing about availability while every in-stock version is a placeholder", async () => {
    const p = await product("starter-mixed-phone", 5, 0);
    await ctx.env.DB.prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked, position, is_active, updated_at) VALUES (?1, '12 GB', 2400000, 2200000, 0, 1, 1, 1, ?2)").bind(p.id, now).run();
    const html = await page(p.slug);
    expect(html).not.toContain("schema.org/InStock");
    expect(html).not.toContain("schema.org/OutOfStock");
  });

  it("marks only untouched starter placeholders when the migration runs", async () => {
    const untouched = await product("starter-untouched", 5, 1);
    const owners = await product("owner-made-phone", 5, 1);
    const otherCount = await product("starter-other-count", 7, 1);
    const stockEdited = await product("starter-stock-edited", 5, 1);
    await ctx.env.DB.prepare("INSERT INTO audit_log (created_at, user_id, action, details) VALUES (?1, NULL, 'stock.updated', ?2)").bind(now, JSON.stringify({ variantId: stockEdited.variantId })).run();
    const sql = readFileSync(path.join(ROOT, "migrations", "0015_stock_checked.sql"), "utf8");
    const update = sql.slice(sql.indexOf("UPDATE product_variants"));
    await ctx.env.DB.prepare(update).run();
    const checked = async (v: number) => (await ctx.env.DB.prepare("SELECT stock_checked AS c FROM product_variants WHERE id = ?1").bind(v).first<{ c: number }>())!.c;
    expect(await checked(untouched.variantId)).toBe(0);
    expect(await checked(owners.variantId)).toBe(1);
    expect(await checked(otherCount.variantId)).toBe(1);
    expect(await checked(stockEdited.variantId)).toBe(1);
  });

  it("loads new starter versions as placeholders", () => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "seed-catalogue.mjs"), "--sql"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked,");
  });
});
