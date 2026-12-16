import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminProduct } from "../shared/products";
import { app } from "../worker/app";
import { PAGE_SIZE, pageWindow } from "../worker/store/catalogue-pages";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;
const now = Date.now();
const catId = async (slug: string) => (await ctx.env.DB.prepare("SELECT id FROM categories WHERE slug = ?1").bind(slug).first<{ id: number }>())!.id;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
async function create(name: string, categorySlug: string, kind?: string) {
  const k = ++n;
  return call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `kind-uid-${k}-xxxxxxxx`,
      slug: `kind-product-${k}`,
      name,
      categoryId: await catId(categorySlug),
      ...(kind !== undefined && { kind }),
      brand: "Noise",
      tagline: "",
      description: "",
      highlights: [],
      specs: [],
      status: "published",
      colours: [],
      variants: [{ id: null, label: "Standard", mrpPaise: 299900, pricePaise: 199900, stock: 3 }],
    },
  });
}
const get = async (p: string) => (await app.request(`${ORIGIN}${p}`, {}, ctx.env)).text();
const names = (html: string) => [...html.matchAll(/<h3 class="card-name"><a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);

describe("product kind", () => {
  it("files a product under the kind the owner chose, whatever its name says", async () => {
    // Named like neither: only the chosen kind decides.
    const res = await create("Noise ColorFit Pro 6", "audio-wearables", "smartwatches");
    expect(res.status).toBe(201);
    expect(((await res.json()) as AdminProduct).kind).toBe("smartwatches");
    expect(names(await get("/category/audio-wearables?type=smartwatches"))).toContain("Noise ColorFit Pro 6");
    expect(names(await get("/category/audio-wearables?type=audio"))).not.toContain("Noise ColorFit Pro 6");
  });

  it("refuses a kind from another category, and an unknown kind", async () => {
    const wrong = await create("Fryer in phones", "mobiles", "air-fryers");
    expect(wrong.status).toBe(400);
    expect(await errorCode(wrong)).toBe("VALIDATION");
    const unknown = await create("Odd kind", "audio-wearables", "toasters");
    expect(unknown.status).toBe(400);
  });

  it("asks for a kind in Audio & wearables when the form has the field, but lets an older page save", async () => {
    const none = await create("Unsorted earbuds", "audio-wearables", "");
    expect(none.status).toBe(400);
    expect(JSON.stringify(await none.json())).toContain("Choose Audio or Smartwatches");
    expect((await create("Old page earbuds", "audio-wearables")).status).toBe(201);
    // Other categories need none.
    expect((await create("Plain mixer", "kitchen-appliances", "")).status).toBe(201);
  });

  it("keeps the saved kind when an older admin page saves without one, and clears it on a category move", async () => {
    const made = (await (await create("Noise Buds VS104", "audio-wearables", "audio")).json()) as AdminProduct;
    const { id, slug: _s, images: _i, kind: _k, ...rest } = made;
    const old = await call(ctx.env, `/api/products/${id}`, { method: "PUT", cookie, body: { ...rest, images: undefined } });
    expect(old.status).toBe(200);
    const kept = (await old.json()) as AdminProduct;
    expect(kept.kind).toBe("audio");
    const { id: _id, slug: _s2, images: _i2, kind: _k2, ...again } = kept;
    const moved = await call(ctx.env, `/api/products/${id}`, { method: "PUT", cookie, body: { ...again, images: undefined, categoryId: await catId("accessories") } });
    expect(moved.status).toBe(200);
    expect(((await moved.json()) as AdminProduct).kind).toBe("");
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(audit!.details).changes.kind).toEqual(["audio", ""]);
  });

  it("fills the kind from the old word rule when the migration runs", async () => {
    const audio = await catId("audio-wearables");
    const kitchen = await catId("kitchen-appliances");
    const insert = (slug: string, name: string, category: number) =>
      ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, brand, category_id, status, created_at, updated_at, highlights, specs) VALUES (?1, ?1, ?2, 'X', ?3, 'published', ?4, ?4, '[]', '[]')")
        .bind(slug, name, category, now)
        .run();
    await insert("mig-watch", "Amazfit Smart Watch", audio);
    await insert("mig-buds", "boAt Airdopes 141", audio);
    await insert("mig-fryer", "Philips Air Fryer HD9200", kitchen);
    await insert("mig-mixer", "Preethi Zodiac Mixer", kitchen);
    const sql = readFileSync(path.join(__dirname, "..", "migrations", "0017_product_kind.sql"), "utf8");
    const backfill = sql.slice(sql.indexOf("UPDATE products"), sql.indexOf("-- Lists filter"));
    await ctx.env.DB.batch(backfill.split(";").map((x) => x.trim()).filter(Boolean).map((x) => ctx.env.DB.prepare(x)));
    const kind = async (slug: string) => (await ctx.env.DB.prepare("SELECT kind FROM products WHERE slug = ?1").bind(slug).first<{ kind: string }>())!.kind;
    expect(await kind("mig-watch")).toBe("smartwatches");
    expect(await kind("mig-buds")).toBe("audio");
    expect(await kind("mig-fryer")).toBe("air-fryers");
    expect(await kind("mig-mixer")).toBe("");
  });
});

describe("lists past the old 200-product limit", () => {
  const TOTAL = 250;

  beforeAll(async () => {
    // 250 tablets in one statement: prices 100 … 349 rupees; every third one out of stock,
    // every fifth one in stock only by a placeholder count; two brands.
    const tablets = await catId("tablets");
    const rows = Array.from({ length: TOTAL }, (_, i) => ({ i, brand: i % 2 ? "Ambrane" : "Portronics" }));
    await ctx.env.DB.prepare(
      `INSERT INTO products (uid, slug, name, brand, category_id, status, created_at, updated_at, highlights, specs)
       SELECT 'bulk-uid-' || json_extract(value, '$.i'), 'bulk-' || json_extract(value, '$.i'), 'Bulk item ' || json_extract(value, '$.i'),
              json_extract(value, '$.brand'), ?2, 'published', ?3 + json_extract(value, '$.i'), ?3, '[]', '[]'
       FROM json_each(?1)`,
    )
      .bind(JSON.stringify(rows), tablets, now)
      .run();
    await ctx.env.DB.prepare(
      `INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, stock_checked, position, is_active, updated_at)
       SELECT p.id, 'One', 50000, 10000 + CAST(substr(p.slug, 6) AS INTEGER) * 100,
              CASE WHEN CAST(substr(p.slug, 6) AS INTEGER) % 3 = 0 THEN 0 ELSE 2 END,
              CASE WHEN CAST(substr(p.slug, 6) AS INTEGER) % 5 = 0 THEN 0 ELSE 1 END, 0, 1, ?1
       FROM products p WHERE p.slug LIKE 'bulk-%'`,
    )
      .bind(now)
      .run();
  });

  it("counts every product, not just the first 200", async () => {
    const html = await get("/category/tablets");
    expect(html).toContain(`<p class="list-count" role="status">${TOTAL} products</p>`);
    expect(html).toContain(`<p class="pager-count">1–${PAGE_SIZE} of ${TOTAL}</p>`);
    expect(html).toMatch(new RegExp(`Ambrane<span class="filter-count">${TOTAL / 2}</span>`));
    // In stock by a confirmed count: not a multiple of 3 (out) nor of 5 (placeholder).
    const confirmed = Array.from({ length: TOTAL }, (_, i) => i).filter((i) => i % 3 !== 0 && i % 5 !== 0).length;
    expect(html).toMatch(new RegExp(`In stock only<span class="filter-count">${confirmed}</span>`));
    const filtered = await get("/category/tablets?stock=in&brand=ambrane");
    const both = Array.from({ length: TOTAL }, (_, i) => i).filter((i) => i % 2 === 1 && i % 3 !== 0 && i % 5 !== 0).length;
    expect(filtered).toContain(`${both} products</p>`);
  });

  it("sorts the whole list by price in the database, cheapest in-stock version first", async () => {
    const low = names(await get("/category/tablets?sort=price-low"));
    // Bulk item 0 is out of stock but has only one version, so it still prices from ₹100.
    expect(low.slice(0, 3)).toEqual(["Bulk item 0", "Bulk item 1", "Bulk item 2"]);
    const high = names(await get("/category/tablets?sort=price-high"));
    expect(high[0]).toBe(`Bulk item ${TOTAL - 1}`);
  });

  it("matches price bands at their edges", async () => {
    // ₹100–₹349 all sit in "Under ₹10,000".
    const html = await get("/category/tablets?price=under-10k");
    expect(html).toContain(`${TOTAL} products</p>`);
    expect(await get("/category/tablets?price=10k-25k")).toContain("No products match these filters.");
  });

  it("pages through the whole list, 24 at a time, with numbered pages", async () => {
    const pages = Math.ceil(TOTAL / PAGE_SIZE);
    const second = await get("/category/tablets?page=2");
    expect(names(second)).toHaveLength(PAGE_SIZE);
    expect(second).toContain(`<p class="pager-count">25–48 of ${TOTAL}</p>`);
    expect(second).toContain('rel="prev"');
    expect(second).toContain('rel="next"');
    expect(second).toContain('<a href="/category/tablets?page=2" aria-current="page" aria-label="Page 2">2</a>');
    // A plain list's later pages are canonical pages of their own, not "noindex".
    expect(second).toContain('<link rel="canonical" href="http://localhost/category/tablets?page=2"');
    expect(second).not.toContain("noindex");
    const last = await get(`/category/tablets?page=${pages}`);
    expect(names(last)).toHaveLength(TOTAL - (pages - 1) * PAGE_SIZE);
    expect(last).not.toContain('rel="next"');
    // Every product appears on exactly one page.
    const seen = new Set<string>();
    for (let p = 1; p <= pages; p++) for (const n of names(await get(`/category/tablets?page=${p}`))) seen.add(n!);
    expect(seen.size).toBe(TOTAL);
    // Past the end is not found; filters keep their own paging.
    expect((await app.request(`${ORIGIN}/category/tablets?page=${pages + 1}`, {}, ctx.env)).status).toBe(404);
    const filtered = await get("/category/tablets?brand=ambrane&page=2");
    expect(filtered).toContain(`25–48 of ${TOTAL / 2}`);
    expect(filtered).toContain('href="/category/tablets?brand=ambrane&amp;page=3"');
  });

  it("shows a short window of page numbers", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(6, 11)).toEqual([1, "gap", 4, 5, 6, 7, 8, "gap", 11]);
    expect(pageWindow(1, 11)).toEqual([1, 2, 3, "gap", 11]);
  });
});
