import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminProduct } from "../shared/products";
import type { ShopSettings } from "../shared/settings";
import { splitBrands } from "../shared/settings";
import { app } from "../worker/app";
import { spotlightProducts } from "../worker/services/catalogue";
import { stripBrands } from "../worker/store/pages";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
});
afterAll(async () => {
  await ctx.dispose();
});

const HOUR = 3_600_000;
let n = 0;
async function add(extra: Record<string, unknown> = {}) {
  const k = ++n;
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `spot-uid-${k}-xxxxxxxx`,
      slug: `spot-product-${k}`,
      name: `Spot Product ${k}`,
      categoryId: 1,
      brand: "Samsung",
      tagline: "A tagline",
      description: "",
      highlights: ["One", "Two", "Three", "Four"],
      specs: [],
      status: "published",
      colours: [],
      variants: [
        { id: null, label: "Big", mrpPaise: 2000000, pricePaise: 1800000, stock: 0 },
        { id: null, label: "Small", mrpPaise: 1500000, pricePaise: 1200000, stock: 4 },
      ],
      ...extra,
    },
  });
  return res;
}
const addOk = async (extra: Record<string, unknown> = {}) => {
  const res = await add(extra);
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
};
const home = async () => (await app.request(`${ORIGIN}/`, {}, ctx.env)).text();

describe("home page spotlight", () => {
  it("shows only published products inside their time window, earliest start first, with their best version", async () => {
    const now = Date.now();
    const later = await addOk({ name: "Second in line", spotlightFrom: now - HOUR });
    const first = await addOk({ name: "First in line", spotlightFrom: now - 2 * HOUR, spotlightUntil: now + HOUR });
    await addOk({ name: "Not yet", spotlightFrom: now + HOUR });
    await addOk({ name: "Already over", spotlightFrom: now - 3 * HOUR, spotlightUntil: now - HOUR });
    await addOk({ name: "Draft spot", status: "draft", spotlightFrom: now - HOUR });
    await addOk({ name: "No versions", variants: [], spotlightFrom: now - HOUR });
    await addOk({ name: "Not chosen" });

    const items = await spotlightProducts(ctx.env.DB, now);
    expect(items.map((i) => i.name)).toEqual(["First in line", "Second in line"]);
    // In stock beats cheaper-but-out; highlights are cut to three.
    expect(items[0]).toMatchObject({ pricePaise: 1200000, mrpPaise: 1500000, stock: 4, highlights: ["One", "Two", "Three"] });
    expect(items[0]!.variantId).toBe(first.variants.find((v) => v.label === "Small")!.id);
    expect(later.spotlightFrom).not.toBeNull();
  });

  it("keeps the home page free of the product banner: the category banners open it, then the brand strip", async () => {
    const html = await home();
    expect(html).not.toContain('class="spotlight"');
    expect(html).not.toContain("spot-slide");
    expect(html).toMatch(/<h1 class="sr-only">/);
    expect(html.indexOf('class="cat-hero"')).toBeLessThan(html.indexOf('class="brands-band"'));
  });

  it("opens the home page with the nine category banners, shown once", async () => {
    const html = await home();
    const hero = html.match(/<section class="cat-hero"[\s\S]*?<\/section>/)![0];
    expect(hero).toContain('aria-roledescription="carousel"');
    expect(hero.match(/class="cat-slide"/g)).toHaveLength(9);
    // The logo is printed in these banners, so none of them zooms.
    expect(hero).not.toContain("can-zoom");
    expect(hero).not.toMatch(/\sstyle=/);
    for (const href of ["/category/mobiles", "/category/smart-tvs", "/category/air-conditioners", "/category/washing-machines", "/category/tablets"]) {
      expect(hero).toContain(`href="${href}"`);
    }
    // A tall picture on phones, the wide one elsewhere; only the first loads straight away.
    expect(hero).toContain('media="(max-width: 700px)" srcset="/static/banners/smartphones-tall.jpg"');
    expect(hero.match(/loading="eager"/g)).toHaveLength(1);
    expect(html.match(/<script src="\/static\/spotlight\.js/g)).toHaveLength(1);
    expect(html).not.toContain("cat-strip");
    // Every banner picture ships with the store.
    for (const src of new Set(hero.match(/\/static\/banners\/[a-z]+-(?:wide|tall)\.jpg/g))) {
      expect(statSync(path.join(__dirname, "..", "public", src)).size).toBeGreaterThan(20_000);
    }
  });

  it("falls back to the newest products with a photo, and to nothing when there are none", async () => {
    await ctx.env.DB.prepare("UPDATE products SET spotlight_from = NULL, spotlight_until = NULL").run();
    const now = Date.now();
    expect(await spotlightProducts(ctx.env.DB, now)).toEqual([]);

    const old = await addOk({ name: "Older with photo" });
    const fresh = await addOk({ name: "Newest with photo" });
    const hidden = await addOk({ name: "Draft with photo", status: "draft" });
    await ctx.env.DB.prepare("UPDATE products SET created_at = created_at - 1000 WHERE id = ?1").bind(old.id).run();
    for (const p of [old, fresh, hidden]) {
      await ctx.env.DB.prepare("INSERT INTO product_images (product_id, src, alt) VALUES (?1, '/media/x.jpg', '')").bind(p.id).run();
    }
    expect((await spotlightProducts(ctx.env.DB, now)).map((i) => i.name)).toEqual(["Newest with photo", "Older with photo"]);

    // A product the owner picks replaces the fallback.
    await addOk({ name: "Owner's pick", spotlightFrom: now - HOUR });
    expect((await spotlightProducts(ctx.env.DB, now)).map((i) => i.name)).toEqual(["Owner's pick"]);
    await ctx.env.DB.prepare("UPDATE products SET spotlight_from = NULL, spotlight_until = NULL").run();
  });

  it("refuses an end before the start, or an end with no start", async () => {
    const now = Date.now();
    const before = await add({ spotlightFrom: now, spotlightUntil: now - HOUR });
    expect(before.status).toBe(400);
    expect(await errorCode(before)).toBe("VALIDATION");
    expect((await add({ spotlightUntil: now + HOUR })).status).toBe(400);
  });

  it("is kept when an older admin page saves without the spotlight fields, and the change is audited", async () => {
    const now = Date.now();
    const p = await addOk({ spotlightFrom: now - HOUR });
    const { spotlightFrom: _f, spotlightUntil: _u, id: _i, uid: _x, slug: _s, createdAt: _c, images: _im, ...rest } = p;
    const res = await call(ctx.env, `/api/products/${p.id}`, {
      method: "PUT",
      cookie,
      body: { ...rest, variants: p.variants.map((v) => ({ ...v })), colours: [], updatedAt: p.updatedAt },
    });
    expect(res.status).toBe(200);
    const saved = (await res.json()) as AdminProduct;
    expect(saved.spotlightFrom).toBe(p.spotlightFrom);

    const off = await call(ctx.env, `/api/products/${p.id}`, {
      method: "PUT",
      cookie,
      body: { ...rest, variants: saved.variants.map((v) => ({ ...v })), colours: [], spotlightFrom: null, spotlightUntil: null, updatedAt: saved.updatedAt },
    });
    expect(off.status).toBe(200);
    expect(((await off.json()) as AdminProduct).spotlightFrom).toBeNull();
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(audit!.details).toContain("spotlightFrom");
  });
});

describe("collections", () => {
  it("groups home appliances on their own page", async () => {
    await addOk({ name: "A Fridge", categoryId: 5 });
    await addOk({ name: "A Microwave", categoryId: 8 });
    await addOk({ name: "A Tablet", categoryId: 2 });
    const res = await app.request(`${ORIGIN}/collections/home-appliances`, {}, ctx.env);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Home Appliances — ");
    expect(html).toContain("A Fridge");
    expect(html).toContain("A Microwave");
    expect(html).not.toContain("A Tablet");
    expect(html).toContain('<link rel="canonical" href="http://localhost/collections/home-appliances"');
  });

  it("sends a single-category collection to its category, and has no page for an unknown one", async () => {
    const moved = await app.request(`${ORIGIN}/collections/wearables`, {}, ctx.env);
    expect(moved.status).toBe(301);
    expect(moved.headers.get("Location")).toBe("/category/audio-wearables");
    expect((await app.request(`${ORIGIN}/collections/mobiles`, {}, ctx.env)).status).toBe(301);
    expect((await app.request(`${ORIGIN}/collections/gadgets`, {}, ctx.env)).status).toBe(200);
    expect((await app.request(`${ORIGIN}/collections/nothing`, {}, ctx.env)).status).toBe(404);
    const xml = await (await app.request(`${ORIGIN}/sitemap.xml`, {}, ctx.env)).text();
    expect(xml).toContain("/collections/home-appliances</loc>");
    expect(xml).not.toContain("/collections/mobiles");
  });
});

describe("brands in the showroom", () => {
  it("splits the owner's list and merges brands that have products, once each", () => {
    expect(splitBrands(" Samsung, LG,\nSony,, ")).toEqual(["Samsung", "LG", "Sony"]);
    const list = stripBrands(["Samsung", "samsung ", "LG", "!!"], [{ slug: "samsung", name: "Samsung", count: 3 }, { slug: "boat", name: "boAt", count: 1 }]);
    expect(list).toEqual([
      { name: "Samsung", slug: "samsung" },
      { name: "LG", slug: null },
      { name: "boAt", slug: "boat" },
    ]);
  });

  it("is edited in Shop details and shown in the strip", async () => {
    const s = (await (await call(ctx.env, "/api/settings/shop", { cookie })).json()) as ShopSettings;
    expect(s.showroomBrands).toContain("Whirlpool"); // filled by the migration
    const { updatedAt, ...rest } = s;
    const tooLong = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: { ...rest, whatsappNumber: "", showroomBrands: `${"x".repeat(41)}, LG`, updatedAt } });
    expect(tooLong.status).toBe(400);
    const res = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: { ...rest, whatsappNumber: "", showroomBrands: "Haier, Croma <b>", updatedAt } });
    expect(res.status).toBe(200);
    const html = await home();
    expect(html).toContain("<span>Haier</span>");
    expect(html).toContain("Croma &lt;b&gt;");
    expect(html).not.toContain("<span>Whirlpool</span>");
  });
});

describe("store header", () => {
  it("has a Shop menu of every category, a header search and banner dots without counter or buttons", async () => {
    const html = await home();
    const menu = html.match(/<details class="nav-shop">[\s\S]*?<\/details>/)![0];
    expect(menu).toContain("<summary");
    expect(menu).toContain('href="/products">All products');
    for (const slug of ["mobiles", "smart-tvs", "accessories"]) expect(menu).toContain(`href="/category/${slug}"`);
    expect(html).toMatch(/<form class="hdr-find" method="get" action="\/search" role="search"><label class="sr" for="hdr-q">/);
    expect(html).toContain('<span class="sr-only">');
    for (const hook of ["data-spot-hold", "data-spot-prev", "data-spot-next", "data-spot-count"]) expect(html).not.toContain(hook);
    // The editorial serif is served by the shop itself.
    const css = readFileSync(path.join(__dirname, "..", "public", "static", "store.css"), "utf8");
    expect(css).toContain('url("/static/fonts/cormorant-garamond-latin-wght-normal.woff2")');
    expect(statSync(path.join(__dirname, "..", "public", "static", "fonts", "cormorant-garamond-latin-wght-normal.woff2")).size).toBeGreaterThan(20_000);
  });

  it("shows the logo, the shop name and both shop numbers once each", async () => {
    await ctx.env.DB.prepare("UPDATE shop_settings SET phone = '99407 97694', whatsapp_number = '919943697694' WHERE id = 1").run();
    let html = await home();
    expect(html).toContain('src="/static/logo-eagle.png"');
    expect(html).toMatch(/class="brand-name">[^<]+</);
    // Each number is its own call link.
    expect(html).toMatch(/Call us: <\/span><a href="tel:\+?9?1?9940797694">99407 97694<\/a>, <a href="tel:\+?9?1?9943697694">99436 97694<\/a>/);
    // The same number for calls and WhatsApp is listed once.
    await ctx.env.DB.prepare("UPDATE shop_settings SET phone = '+91 99436 97694' WHERE id = 1").run();
    html = await home();
    expect(html).not.toContain(">99436 97694</a>");
    expect(html).toContain("+91 99436 97694");
  });
});

describe("motion and micro-interactions", () => {
  it("marks up the arrows, the gold rules, the adaptive New arrivals row and the cart tick", async () => {
    const p = await addOk({ name: "Motion product" });
    const html = await home();
    const hero = html.match(/<section class="cat-hero"[\s\S]*?<\/section>/)![0];
    expect(hero.match(/class="btn btn-gold">Shop [^<]*<svg class="go-arrow"/g)).toHaveLength(9);
    expect(html.match(/class="section-title[^"]*ruled/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toMatch(/class="head-link" href="\/products">All products<svg class="go-arrow"/);
    expect(html.match(/<span class="bento-name">[^<]*<\/span><svg class="go-arrow"/g)!.length).toBe(html.match(/class="bento-name"/g)!.length);
    const grid = html.match(/<div class="grid" data-count="(\d+)">([\s\S]*?)<\/section>/)!;
    expect(grid[2]!.match(/<article class="card"/g)).toHaveLength(Number(grid[1]));

    const page = await (await app.request(`${ORIGIN}/products/${p.slug}`, {}, ctx.env)).text();
    // Both confirmations (the buy box and the phone bar) carry the tick; it starts hidden.
    expect(page.match(/data-cart-added[^>]*hidden[^>]*><svg class="tick"/g)).toHaveLength(2);
  });

  it("keeps the motion within the brief: small distances, reduced motion respected, hover only where it exists", () => {
    const css = readFileSync(path.join(__dirname, "..", "public", "static", "store.css"), "utf8");
    expect(css).toMatch(/@keyframes cat-drift \{\s*from \{\s*transform: scale\(1\);\s*\}\s*to \{\s*transform: scale\(1\.025\);/);
    expect(css).toMatch(/\.reveal \{\s*opacity: 0;\s*transform: translateY\(12px\);/);
    expect(css).toMatch(/\.spot-ready \.cat-text > \* \{\s*opacity: 0;\s*transform: translateY\(10px\);/);
    // Zoom only on slides that may zoom; transitions off under reduced motion.
    expect(css).toContain(".spot-ready .is-active.can-zoom img");
    expect(css).not.toContain(".spot-ready .is-active.cat-slide img");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\* \{\s*transition: none !important;/);
    // The lifts and tile hovers sit inside the hover-capable media query.
    const hover = css.slice(css.indexOf("@media (hover: hover) and (pointer: fine)"));
    expect(hover.slice(0, hover.indexOf("\n}\n"))).toContain(".card:hover .card-pic");
    const js = readFileSync(path.join(__dirname, "..", "public", "static", "cart.js"), "utf8");
    expect(js).toContain('if (!write(lines)) return say(');
  });
});
