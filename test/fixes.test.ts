import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../worker/app";
import { listProducts } from "../worker/services/catalogue";
import { createTestContext, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
const now = Date.now();
let n = 0;
const ids: Record<string, number> = {};

beforeAll(async () => {
  ctx = await createTestContext();
  const { results } = await ctx.env.DB.prepare("SELECT id, slug FROM categories").all<{ id: number; slug: string }>();
  for (const r of results) ids[r.slug] = r.id;
});
afterAll(async () => {
  await ctx.dispose();
});

/** A published product with one version; later ones are newer. */
async function add(name: string, category: string, o: { brand?: string; tagline?: string; stock?: number; price?: number; kind?: string } = {}) {
  const k = ++n;
  const row = await ctx.env.DB.prepare(
    `INSERT INTO products (uid, slug, name, brand, category_id, tagline, status, created_at, updated_at, highlights, specs, kind)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'published', ?7, ?7, '[]', '[]', ?8) RETURNING id`,
  )
    .bind(`fix-uid-${k}-xxxx`, `fix-product-${k}`, name, o.brand ?? "Test", ids[category], o.tagline ?? "", now + k, o.kind ?? "")
    .first<{ id: number }>();
  const v = await ctx.env.DB.prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, is_active, updated_at) VALUES (?1, '8 GB + 256 GB', 3000000, ?2, ?3, 0, 1, ?4) RETURNING id")
    .bind(row!.id, o.price ?? 2500000, o.stock ?? 5, now)
    .first<{ id: number }>();
  return { id: row!.id, slug: `fix-product-${k}`, variantId: v!.id };
}
const get = (path: string) => app.request(`${ORIGIN}${path}`, {}, ctx.env);

describe("Request order keeps the chosen quantity", () => {
  it("opens the order form with the quantity, version and total from the product page", async () => {
    const p = await add("Redmi Note 14 Pro 5G", "mobiles", { brand: "Redmi", stock: 3 });
    const page = await (await get(`/products/${p.slug}`)).text();
    expect(page).toMatch(/href="\/order\?variant=\d+" rel="nofollow" data-order-now/);

    const html = await (await get(`/order?variant=${p.variantId}&qty=2`)).text();
    expect(html).toMatch(/<option value="2" selected="">2<\/option>/);
    expect(html).toContain("8 GB + 256 GB");
    expect(html).toContain(`data-unit="2500000"`);
    // The total starts at the chosen quantity; cart.js keeps it in step.
    expect(html).toMatch(/data-order-total="true">₹50,000<\/output>/);
    // More than the stock, or nonsense, falls back within limits.
    expect(await (await get(`/order?variant=${p.variantId}&qty=9`)).text()).toMatch(/<option value="3" selected="">3<\/option>/);
    expect(await (await get(`/order?variant=${p.variantId}&qty=abc`)).text()).toMatch(/<option value="1" selected="">1<\/option>/);
  });
});

describe("search relevance", () => {
  it("lists iPhones before iPhone accessories, and the exact name first", async () => {
    await add("Apple iPhone 16", "mobiles", { brand: "Apple", tagline: "A18 chip" });
    await add("Apple iPhone 16 Pro", "mobiles", { brand: "Apple" });
    await add("Apple 20W USB-C Power Adapter", "accessories", { brand: "Apple", tagline: "Fast charging for iPhone and iPad" });
    await add("Apple MagSafe Charger (1 m)", "accessories", { brand: "Apple", tagline: "Snap-on wireless charging for iPhone" });
    await add("Spigen case for iPhone 16", "accessories", { brand: "Spigen" });

    const names = async (q: string) => (await listProducts(ctx.env.DB, { q })).map((p) => p.name);
    const iphone = await names("iphone");
    expect(iphone.slice(0, 2).sort()).toEqual(["Apple iPhone 16", "Apple iPhone 16 Pro"]);
    // A product named for the iPhone comes before ones that only mention it.
    expect(iphone.slice(2)).toEqual(["Spigen case for iPhone 16", "Apple MagSafe Charger (1 m)", "Apple 20W USB-C Power Adapter"]);
    expect((await names("apple iphone 16"))[0]).toBe("Apple iPhone 16");
    expect((await names("iphone 16 pro"))[0]).toBe("Apple iPhone 16 Pro");

    const html = await (await get("/search?q=iphone")).text();
    expect(html.indexOf("Apple iPhone 16")).toBeLessThan(html.indexOf("Power Adapter"));
    expect(html).toContain("Best match");
    // The search can be cleared.
    expect(html).toContain('href="/products" rel="nofollow">“iphone”');
  });

  it("suggests categories when nothing matches", async () => {
    const html = await (await get("/search?q=zzqx")).text();
    expect(html).toContain("Nothing matches “zzqx”");
    expect(html).toContain('<ul class="empty-links">');
    expect(html).toContain('href="/category/mobiles"');
  });
});

describe("kinds of product inside a category", () => {
  it("lists audio, smartwatches and air fryers on their own, with a heading and a removable filter", async () => {
    // The kind is set on the product (admin's Kind field), not read from its name.
    await add("Sony WH-1000XM5", "audio-wearables", { tagline: "Noise cancelling headphones", kind: "audio" });
    await add("Apple Watch Series 10", "audio-wearables", { tagline: "The thinnest Apple Watch", kind: "smartwatches" });
    await add("Amazfit Bip 6", "audio-wearables", { tagline: "A big AMOLED smartwatch", kind: "smartwatches" });
    await add("Philips 2000 Series Air Fryer", "kitchen-appliances", { kind: "air-fryers" });
    await add("Prestige Mixer Grinder", "kitchen-appliances");

    const audio = await (await get("/category/audio-wearables?type=audio")).text();
    expect(audio).toContain("<h1>Audio</h1>");
    expect(audio).toContain("Sony WH-1000XM5");
    expect(audio).not.toContain("Apple Watch Series 10");
    expect(audio).not.toContain("Amazfit Bip 6");
    expect(audio).toContain('<link rel="canonical" href="http://localhost/category/audio-wearables?type=audio"');

    const watches = await (await get("/category/audio-wearables?type=smartwatches")).text();
    expect(watches).toContain("<h1>Smartwatches</h1>");
    expect(watches).toContain("Apple Watch Series 10");
    expect(watches).toContain("Amazfit Bip 6");
    expect(watches).not.toContain("Sony WH-1000XM5");
    // The filter in force can be taken off, back to the whole category.
    expect(watches).toMatch(/<p class="active-filters"><a href="\/category\/audio-wearables" rel="nofollow">Smartwatches/);

    const fryers = await (await get("/category/kitchen-appliances?type=air-fryers")).text();
    expect(fryers).toContain("<h1>Air fryers</h1>");
    expect(fryers).toContain("Philips 2000 Series Air Fryer");
    expect(fryers).not.toContain("Prestige Mixer Grinder");
    expect(fryers).toContain("<title>Air fryers — ");

    // An unknown kind is ignored: the whole category.
    const all = await (await get("/category/kitchen-appliances?type=nope")).text();
    expect(all).toContain("Prestige Mixer Grinder");

    // The home banners open these lists.
    const home = await (await get("/")).text();
    expect(home).toContain('href="/category/audio-wearables?type=audio"');
    expect(home).toContain('href="/category/audio-wearables?type=smartwatches"');
    expect(home).toContain('href="/category/kitchen-appliances?type=air-fryers"');
  });

  it("puts accessories with tablets under Gadgets & others", async () => {
    await add("Xiaomi Pad 7", "tablets");
    const html = await (await get("/collections/gadgets")).text();
    expect(html).toContain("Xiaomi Pad 7");
    expect(html).toContain("Apple MagSafe Charger (1 m)");
  });
});
