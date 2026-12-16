import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../shared/catalogue";
import type { AdminProduct } from "../shared/products";
import { app } from "../worker/app";
import { call, createTestContext, createUser, login, ORIGIN, type TestContext } from "./helpers";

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
/** A published phone with one version: MRP ₹20,000, price ₹18,000. */
async function product(opts: { uid?: string; name?: string; slug?: string; mrpChecked: 0 | 1 }) {
  const k = ++n;
  const slug = opts.slug ?? `mrp-product-${k}`;
  const p = await ctx.env.DB.prepare(
    `INSERT INTO products (uid, slug, name, brand, category_id, status, created_at, updated_at, highlights, specs)
     VALUES (?1, ?2, ?3, 'Vivo', 1, 'published', ?4, ?4, '[]', '[]') RETURNING id`,
  )
    .bind(opts.uid ?? `mrp-uid-${k}-xxxxxxxx`, slug, opts.name ?? `MRP Phone ${k}`, now + k)
    .first<{ id: number }>();
  const v = await ctx.env.DB.prepare(
    "INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked, mrp_checked, position, is_active, updated_at) VALUES (?1, '8 GB', 2000000, 1800000, 3, 1, ?2, 0, 1, ?3) RETURNING id",
  )
    .bind(p!.id, opts.mrpChecked, now)
    .first<{ id: number }>();
  return { id: p!.id, slug, variantId: v!.id };
}
const get = async (p: string) => (await app.request(`${ORIGIN}${p}`, {}, ctx.env)).text();
/** The product's own buy column (not the related products below it). */
const buy = async (slug: string) => {
  const html = await get(`/products/${slug}`);
  return html.slice(html.indexOf('<div class="buy">'), html.indexOf('<div class="accordion">'));
};
const card = (html: string, slug: string) => {
  const at = html.indexOf(`href="/products/${slug}"><`);
  return html.slice(html.lastIndexOf('<article class="card"', at), html.indexOf("</article>", at));
};

describe("discounts only from a checked MRP", () => {
  it("shows the starter catalogue's researched MRP as the plain price: no strike-through, no % off", async () => {
    const p = await product({ mrpChecked: 0 });
    const page = await buy(p.slug);
    expect(page).toContain("₹18,000");
    expect(page).not.toContain("₹20,000");
    expect(page).not.toContain("% off");
    expect(card(await get("/category/mobiles"), p.slug)).not.toContain("price-mrp");
    const order = await get(`/order?variant=${p.variantId}`);
    expect(order).not.toContain("₹20,000");
  });

  it("shows the MRP and the discount once the owner has checked it", async () => {
    const p = await product({ mrpChecked: 1 });
    const page = await buy(p.slug);
    expect(page).toContain('<s class="price-mrp">₹20,000</s>');
    expect(page).toContain("10% off");
  });

  it("records the MRP the customer was shown on the order", async () => {
    const p = await product({ mrpChecked: 0 });
    const body = new URLSearchParams({ uid: "mrp-order-uid-xxxxxxxx", variant: String(p.variantId), qty: "1", name: "Ravi Kumar", phone: "98765 43210", note: "", website: "" });
    const res = await app.request(`${ORIGIN}/order`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": "10.9.9.9" }, body }, ctx.env);
    expect(res.status).toBe(303);
    const item = await ctx.env.DB.prepare("SELECT mrp_paise, unit_price_paise FROM order_items WHERE variant_id = ?1").bind(p.variantId).first<{ mrp_paise: number; unit_price_paise: number }>();
    expect(item).toEqual({ mrp_paise: 1800000, unit_price_paise: 1800000 });
  });

  it("is ticked in admin, kept on an unrelated save, and an older form's new price counts as checked", async () => {
    const p = await product({ mrpChecked: 0 });
    const read = async () => (await (await call(ctx.env, `/api/products/${p.id}`, { cookie })).json()) as AdminProduct;
    const save = async (body: Record<string, unknown>) => call(ctx.env, `/api/products/${p.id}`, { method: "PUT", cookie, body });
    const strip = ({ id: _i, slug: _s, images: _im, ...rest }: AdminProduct) => ({ ...rest, images: undefined });

    let now = await read();
    expect(now.variants[0]!.mrpChecked).toBe(false);
    // A save that leaves the tick and the prices alone changes nothing.
    expect((await save({ ...strip(now), name: "Renamed MRP phone" })).status).toBe(200);
    now = await read();
    expect(now.variants[0]!.mrpChecked).toBe(false);
    // Ticking it shows the discount, and the audit row says so.
    expect((await save({ ...strip(now), variants: now.variants.map((v) => ({ ...v, mrpChecked: true })) })).status).toBe(200);
    expect(await buy(p.slug)).toContain("10% off");
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(audit!.details).toContain('"mrpChecked":[false,true]');
    // Unticking hides it again.
    now = await read();
    expect((await save({ ...strip(now), variants: now.variants.map((v) => ({ ...v, mrpChecked: false })) })).status).toBe(200);
    expect(await buy(p.slug)).not.toContain("% off");
    // An older admin page sends no tick: typing a new MRP is a deliberate price change.
    now = await read();
    const older = now.variants.map(({ mrpChecked: _m, ...v }) => ({ ...v, mrpPaise: 2100000 }));
    expect((await save({ ...strip(now), variants: older })).status).toBe(200);
    expect((await read()).variants[0]!.mrpChecked).toBe(true);
  });

  it("marks only the starter catalogue's untouched versions as unchecked when the migration runs", async () => {
    const starter = await product({ uid: "starter-mrp-untouched-xx", mrpChecked: 1 });
    const saved = await product({ uid: "starter-mrp-saved-xxxxxx", mrpChecked: 1 });
    const own = await product({ uid: "owner-mrp-product-xxxxxx", mrpChecked: 1 });
    const user = await ctx.env.DB.prepare("SELECT id FROM users LIMIT 1").first<{ id: number }>();
    await ctx.env.DB.prepare("INSERT INTO audit_log (created_at, user_id, action, details) VALUES (?1, ?2, 'product.updated', ?3)")
      .bind(now, user!.id, JSON.stringify({ id: saved.id }))
      .run();
    const sql = readFileSync(path.join(__dirname, "..", "migrations", "0018_mrp_checked_and_redirects.sql"), "utf8");
    const update = sql.slice(sql.indexOf("UPDATE product_variants SET mrp_checked = 0"), sql.indexOf("-- 2."));
    await ctx.env.DB.prepare(update.trim().replace(/;$/, "")).run();
    const flag = async (id: number) => (await ctx.env.DB.prepare("SELECT mrp_checked AS f FROM product_variants WHERE id = ?1").bind(id).first<{ f: number }>())!.f;
    expect(await flag(starter.variantId)).toBe(0);
    expect(await flag(saved.variantId)).toBe(1);
    expect(await flag(own.variantId)).toBe(1);
  });
});

describe("old product addresses", () => {
  it("moves the Xiaomi 17T from /products/products to /products/xiaomi-17t and keeps the old address working", async () => {
    const p = await product({ name: "Xiaomi 17T", slug: "products", mrpChecked: 1 });
    const sql = readFileSync(path.join(__dirname, "..", "migrations", "0018_mrp_checked_and_redirects.sql"), "utf8");
    const fix = sql.slice(sql.indexOf("INSERT INTO product_redirects"));
    const statements = fix.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean);
    await ctx.env.DB.batch(statements.map((x) => ctx.env.DB.prepare(x)));
    const row = await ctx.env.DB.prepare("SELECT slug FROM products WHERE id = ?1").bind(p.id).first<{ slug: string }>();
    expect(row!.slug).toBe("xiaomi-17t");
    expect(await get("/products/xiaomi-17t")).toContain("Xiaomi 17T");
    const old = await app.request(`${ORIGIN}/products/products?variant=${p.variantId}`, {}, ctx.env);
    expect(old.status).toBe(301);
    expect(old.headers.get("location")).toBe(`/products/xiaomi-17t?variant=${p.variantId}`);
    const audit = await ctx.env.DB.prepare("SELECT user_id, details FROM audit_log WHERE details LIKE '%migration 0018%'").first<{ user_id: number | null; details: string }>();
    expect(audit!.user_id).toBeNull();
    expect(JSON.parse(audit!.details).changes.slug).toEqual(["products", "xiaomi-17t"]);
    // Running it again changes nothing (the new address is taken).
    await ctx.env.DB.batch(statements.map((x) => ctx.env.DB.prepare(x)));
    expect((await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM product_redirects").first<{ n: number }>())!.n).toBe(1);
  });

  it("is a 404 for an address that never existed, or whose product is a draft", async () => {
    expect((await app.request(`${ORIGIN}/products/never-was-here`, {}, ctx.env)).status).toBe(404);
    const p = await product({ mrpChecked: 1 });
    await ctx.env.DB.prepare("INSERT INTO product_redirects (old_slug, product_id, created_at) VALUES ('old-draft-address', ?1, ?2)").bind(p.id, now).run();
    await ctx.env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?1").bind(p.id).run();
    expect((await app.request(`${ORIGIN}/products/old-draft-address`, {}, ctx.env)).status).toBe(404);
  });
});

describe("direct order request page", () => {
  it("calls the sum an estimated subtotal, like the cart", async () => {
    const p = await product({ mrpChecked: 1 });
    const html = await get(`/order?variant=${p.variantId}&qty=2`);
    expect(html).toContain(`<p class="order-subtotal">Estimated subtotal <output for="qty" data-order-total="true">₹36,000</output>`);
  });
});

describe("catalogue counts agree", () => {
  it("the showroom tiles, All products and the sitemap count the same published products", async () => {
    // Every category belongs to exactly one showroom tile, so the tiles add up to the whole catalogue.
    const { results } = await ctx.env.DB.prepare("SELECT slug FROM categories").all<{ slug: string }>();
    const inTiles = COLLECTIONS.flatMap((c) => [...c.categories]);
    expect(new Set(inTiles).size).toBe(inTiles.length);
    expect(results.map((r) => r.slug).sort()).toEqual([...inTiles].sort());

    const home = await get("/");
    const tiles = [...home.matchAll(/class="bento-count">(\d+) products?</g)].reduce((sum, m) => sum + Number(m[1]), 0);
    const all = Number((await get("/products")).match(/role="status">(\d+) products?</)![1]);
    const sitemap = [...(await get("/sitemap.xml")).matchAll(/<loc>[^<]*\/products\/[^<]+<\/loc>/g)].length;
    const published = (await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE status = 'published'").first<{ n: number }>())!.n;
    expect(all).toBe(published);
    expect(tiles).toBe(published);
    expect(sitemap).toBe(published);
  });
});
