import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickVariant, slugify, stockState, imagesForColour } from "../shared/catalogue";
import { discountPercent, formatRupees, parseRupees, rupeesDecimal } from "../shared/money";
import { app } from "../worker/app";
import { createTestContext, type TestContext } from "./helpers";

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.dispose();
});

const get = (path: string) => app.request(`http://localhost${path}`, {}, ctx.env);
const now = Date.now();

async function addProduct(o: {
  slug: string;
  name: string;
  category?: number;
  status?: "draft" | "published";
  tagline?: string;
  createdAt?: number;
  variants?: { label: string; mrp: number; price: number; stock: number; active?: number }[];
  colours?: { name: string; swatch?: string }[];
  images?: { src: string; alt?: string; colour?: number }[];
}): Promise<number> {
  const row = await ctx.env.DB
    .prepare(
      `INSERT INTO products (uid, slug, name, category_id, tagline, status, created_at, updated_at, highlights, specs)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, '["Fast charging"]', '[{"label":"Display","value":"6.67 inch AMOLED"}]') RETURNING id`,
    )
    .bind(`uid-${o.slug}-xxxx`, o.slug, o.name, o.category ?? 1, o.tagline ?? "", o.status ?? "published", o.createdAt ?? now)
    .first<{ id: number }>();
  const id = row!.id;
  const colourIds: number[] = [];
  for (const [i, c] of (o.colours ?? []).entries()) {
    const r = await ctx.env.DB
      .prepare("INSERT INTO product_colours (product_id, name, swatch, position) VALUES (?1, ?2, ?3, ?4) RETURNING id")
      .bind(id, c.name, c.swatch ?? "", i)
      .first<{ id: number }>();
    colourIds.push(r!.id);
  }
  for (const [i, v] of (o.variants ?? []).entries()) {
    await ctx.env.DB
      .prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, is_active, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)")
      .bind(id, v.label, v.mrp, v.price, v.stock, i, v.active ?? 1, now)
      .run();
  }
  for (const [i, im] of (o.images ?? []).entries()) {
    await ctx.env.DB
      .prepare("INSERT INTO product_images (product_id, colour_id, src, alt, position) VALUES (?1,?2,?3,?4,?5)")
      .bind(id, im.colour === undefined ? null : colourIds[im.colour]!, im.src, im.alt ?? "", i)
      .run();
  }
  return id;
}

describe("money helpers", () => {
  it("formats rupees with Indian grouping and drops zero paise", () => {
    expect(formatRupees(19950)).toBe("₹199.50");
    expect(formatRupees(2399900)).toBe("₹23,999");
    expect(formatRupees(123456700)).toBe("₹12,34,567");
    expect(formatRupees(5)).toBe("₹0.05");
    expect(formatRupees(0)).toBe("₹0");
    expect(() => formatRupees(1.5)).toThrow(RangeError);
    expect(() => formatRupees(-1)).toThrow(RangeError);
  });
  it("computes the discount with integer maths, rounded down", () => {
    expect(discountPercent(1000000, 900000)).toBe(10);
    expect(discountPercent(300, 200)).toBe(33);
    expect(discountPercent(1000, 1000)).toBe(0);
    expect(discountPercent(1000, 1200)).toBe(0);
    expect(discountPercent(0, 0)).toBe(0);
  });
  it("parses typed amounts and rejects junk", () => {
    expect(parseRupees("₹23,999")).toBe(2399900);
    expect(parseRupees("199.5")).toBe(19950);
    expect(parseRupees("199.05")).toBe(19905);
    expect(parseRupees("1.234")).toBeNull();
    expect(parseRupees("-5")).toBeNull();
    expect(parseRupees("abc")).toBeNull();
    expect(parseRupees("")).toBeNull();
  });
  it("writes a plain decimal for structured data", () => {
    expect(rupeesDecimal(2399900)).toBe("23999.00");
    expect(rupeesDecimal(19905)).toBe("199.05");
  });
});

describe("catalogue helpers", () => {
  it("slugifies names", () => {
    expect(slugify("Redmi Note 14 Pro+ 5G")).toBe("redmi-note-14-pro-plus-5g");
    expect(slugify("  Mi Soundbar & Sub!! ")).toBe("mi-soundbar-and-sub");
    expect(slugify("!!!")).toBe("product");
  });
  it("classifies stock", () => {
    expect(stockState(0)).toBe("out");
    expect(stockState(3)).toBe("low");
    expect(stockState(4)).toBe("in_stock");
  });
  it("preselects the asked variant, else the cheapest in stock, else the first", () => {
    const v = (id: number, pricePaise: number, stock: number) => ({ id, label: String(id), mrpPaise: pricePaise, pricePaise, stock, stockChecked: true });
    const list = [v(1, 100, 0), v(2, 300, 5), v(3, 200, 5)];
    expect(pickVariant(list, 2)?.id).toBe(2);
    expect(pickVariant(list, 99)?.id).toBe(3);
    expect(pickVariant([v(1, 300, 0), v(2, 100, 0)])?.id).toBe(2);
    expect(pickVariant([])).toBeUndefined();
  });
  it("shows a colour's own pictures, else the shared ones", () => {
    const im = (id: number, colourId: number | null) => ({ id, colourId, src: `/${id}.jpg`, alt: "" });
    const all = [im(1, null), im(2, 7), im(3, 8)];
    expect(imagesForColour(all, 7).map((i) => i.id)).toEqual([2]);
    expect(imagesForColour(all, 9).map((i) => i.id)).toEqual([1]);
  });
});

describe("catalogue schema", () => {
  it("seeds phone and appliance categories, with brand-neutral wording", async () => {
    const { results } = await ctx.env.DB.prepare("SELECT slug, blurb FROM categories ORDER BY position").all<{ slug: string; blurb: string }>();
    expect(results.map((r) => r.slug)).toEqual(["mobiles", "tablets", "smart-tvs", "audio-wearables", "refrigerators", "washing-machines", "air-conditioners", "kitchen-appliances", "accessories"]);
    for (const r of results) expect(r.blurb).not.toMatch(/xiaomi|redmi/i);
  });
  it("refuses a selling price above the MRP, negative stock and unknown status", async () => {
    const id = await addProduct({ slug: "schema-probe", name: "Probe", variants: [{ label: "ok", mrp: 1000, price: 900, stock: 1 }] });
    const bad = (sql: string, ...b: unknown[]) => ctx.env.DB.prepare(sql).bind(...b).run();
    await expect(bad("INSERT INTO product_variants (product_id,label,mrp_paise,price_paise,stock,updated_at) VALUES (?1,'x',1000,1001,1,0)", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_variants (product_id,label,mrp_paise,price_paise,stock,updated_at) VALUES (?1,'y',1000,900,-1,0)", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_variants (product_id,label,mrp_paise,price_paise,stock,updated_at) VALUES (?1,'z',1000,0,1,0)", id)).rejects.toThrow();
    await expect(bad("UPDATE products SET status = 'archived' WHERE id = ?1", id)).rejects.toThrow();
  });
  it("refuses a duplicate slug, a duplicate variant label and bad swatches or image links", async () => {
    const id = await addProduct({ slug: "schema-dupes", name: "Dupes", variants: [{ label: "8 GB", mrp: 1000, price: 1000, stock: 1 }] });
    const bad = (sql: string, ...b: unknown[]) => ctx.env.DB.prepare(sql).bind(...b).run();
    await expect(addProduct({ slug: "schema-dupes", name: "Again" })).rejects.toThrow();
    await expect(bad("INSERT INTO product_variants (product_id,label,mrp_paise,price_paise,stock,updated_at) VALUES (?1,'8 GB',1000,1000,1,0)", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_colours (product_id,name,swatch) VALUES (?1,'Red','red')", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_colours (product_id,name,swatch) VALUES (?1,'Red','#12345g')", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_colours (product_id,name,swatch) VALUES (?1,'Blue','#0071E3')", id)).resolves.toBeTruthy();
    await expect(bad("INSERT INTO product_images (product_id,src) VALUES (?1,'javascript:alert(1)')", id)).rejects.toThrow();
    await expect(bad("INSERT INTO product_images (product_id,src) VALUES (?1,'http://insecure.example/a.jpg')", id)).rejects.toThrow();
  });
});

describe("store catalogue pages", () => {
  beforeAll(async () => {
    await ctx.env.DB.prepare("UPDATE shop_settings SET whatsapp_number = '919876543210' WHERE id = 1").run();
    await addProduct({
      slug: "redmi-note-14-pro-5g",
      name: "Redmi Note 14 Pro 5G",
      tagline: "200 MP camera",
      createdAt: now - 1000,
      variants: [
        { label: "8 GB + 128 GB", mrp: 2699900, price: 2399900, stock: 5 },
        { label: "8 GB + 256 GB", mrp: 2999900, price: 2699900, stock: 0 },
      ],
      colours: [{ name: "Midnight Black", swatch: "#111111" }, { name: "Coral Purple", swatch: "#8a5fd0" }],
      images: [{ src: "/media/a.jpg", alt: "Front" }, { src: "/media/purple.jpg", alt: "Purple", colour: 1 }],
    });
    await addProduct({
      slug: "redmi-pad-2",
      name: "Redmi Pad 2",
      category: 2,
      tagline: "Big screen",
      createdAt: now - 2000,
      variants: [{ label: "6 GB + 128 GB", mrp: 1299900, price: 1299900, stock: 2 }],
    });
    await addProduct({ slug: "secret-draft", name: "Secret Draft", status: "draft", variants: [{ label: "x", mrp: 100, price: 100, stock: 1 }] });
    await addProduct({ slug: "no-price-yet", name: "No Price Yet", createdAt: now - 3000 });
    await addProduct({
      slug: "hidden-variant-only",
      name: "Hidden Variant Only",
      createdAt: now - 4000,
      variants: [{ label: "hidden", mrp: 500, price: 500, stock: 9, active: 0 }],
    });
  });

  it("lists published products only, newest first, with 'From' price and no draft", async () => {
    const res = await get("/products");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Redmi Note 14 Pro 5G");
    expect(html).toContain("Redmi Pad 2");
    expect(html).not.toContain("Secret Draft");
    expect(html.indexOf("Redmi Note 14 Pro 5G")).toBeLessThan(html.indexOf("Redmi Pad 2"));
    // From price is the cheapest variant in stock, with MRP and a rounded-down discount.
    expect(html).toContain("From");
    expect(html).toContain("₹23,999");
    expect(html).toContain("₹26,999");
    expect(html).toContain("11% off");
    expect(html).toContain("Ask for price");
    expect(html).toContain("<title>All products — Sri Vishnu Communications</title>");
    expect(html).toContain('<link rel="canonical" href="http://localhost/products"');
  });

  it("does not use an inactive variant for the price", async () => {
    const html = await (await get("/products")).text();
    const card = html.slice(html.indexOf("Hidden Variant Only"));
    expect(card.slice(0, 400)).toContain("Ask for price");
  });

  it("filters by category and returns 404 for an unknown or malformed category", async () => {
    const tablets = await (await get("/category/tablets")).text();
    expect(tablets).toContain("Redmi Pad 2");
    expect(tablets).not.toContain("Redmi Note 14 Pro 5G");
    expect(tablets).toContain("<title>Tablets — Sri Vishnu Communications</title>");
    expect((await get("/category/phones")).status).toBe(404);
    expect((await get("/category/Bad_Slug!")).status).toBe(404);
  });

  it("searches by name, keeps search results out of Google, and treats wildcards literally", async () => {
    const res = await get("/products?q=pad");
    const html = await res.text();
    expect(html).toContain("Redmi Pad 2");
    expect(html).not.toContain("Redmi Note 14 Pro 5G");
    expect(html).toContain('content="noindex');
    const wild = await (await get("/products?q=%25")).text();
    expect(wild).toContain("Nothing matches");
    const none = await (await get("/products?q=zzzz")).text();
    expect(none).toContain("Ask us on WhatsApp");
  });

  it("sorts by price, putting unpriced products last both ways", async () => {
    const low = await (await get("/products?sort=price-low")).text();
    expect(low.indexOf("Redmi Pad 2")).toBeLessThan(low.indexOf("Redmi Note 14 Pro 5G"));
    expect(low.indexOf("No Price Yet")).toBeGreaterThan(low.indexOf("Redmi Note 14 Pro 5G"));
    const high = await (await get("/products?sort=price-high")).text();
    expect(high.indexOf("Redmi Pad 2")).toBeGreaterThan(high.indexOf("Redmi Note 14 Pro 5G"));
    expect(high.indexOf("No Price Yet")).toBeGreaterThan(high.indexOf("Redmi Pad 2"));
    // An unknown sort falls back to the default and stays indexable.
    expect(await (await get("/products?sort=nonsense")).text()).not.toContain('content="noindex');
  });

  it("renders a product page with variants, stock, colour, WhatsApp link and JSON-LD", async () => {
    const res = await get("/products/redmi-note-14-pro-5g");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Redmi Note 14 Pro 5G — price and availability | Sri Vishnu Communications</title>");
    expect(html).toContain('<link rel="canonical" href="http://localhost/products/redmi-note-14-pro-5g"');
    expect(html).toContain('property="og:type" content="product"');
    expect(html).toContain('property="og:image" content="http://localhost/media/a.jpg"');
    expect(html).toContain("8 GB + 256 GB");
    expect(html).toContain("out of stock");
    expect(html).toContain("5 in stock");
    expect(html).toContain("Midnight Black");
    expect(html).toContain("Display");
    expect(html).toContain("6.67 inch AMOLED");
    // Customers' choices never appear in the canonical URL, and links carry the choice as a query.
    expect(html).toContain("?variant=");
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>);
    const types = blocks.map((b) => b["@type"]);
    expect(types).toContain("ElectronicsStore");
    expect(types).toContain("Product");
    expect(types).toContain("BreadcrumbList");
    const product = blocks.find((b) => b["@type"] === "Product")!;
    const offers = product.offers as Record<string, unknown>;
    expect(offers.priceCurrency).toBe("INR");
    expect(offers.lowPrice).toBe("23999.00");
    expect(offers.highPrice).toBe("26999.00");
    expect(offers.availability).toBe("https://schema.org/InStock");
  });

  it("uses the chosen variant and colour, and falls back safely on bad query values", async () => {
    const { results } = await ctx.env.DB.prepare("SELECT id, label FROM product_variants WHERE label = '8 GB + 256 GB'").all<{ id: number }>();
    const html = await (await get(`/products/redmi-note-14-pro-5g?variant=${results[0]!.id}`)).text();
    expect(html).toContain("Out of stock");
    expect(html).toContain("Ask when it&#39;s back");
    const colour = await ctx.env.DB.prepare("SELECT id FROM product_colours WHERE name = 'Coral Purple'").first<{ id: number }>();
    const purple = await (await get(`/products/redmi-note-14-pro-5g?colour=${colour!.id}`)).text();
    expect(purple).toContain("/media/purple.jpg");
    for (const junk of ["variant=abc", "variant=999999999999", "colour=-1", "variant=%00", "variant[]=1"]) {
      expect((await get(`/products/redmi-note-14-pro-5g?${junk}`)).status).toBe(200);
    }
  });

  it("puts the product, choice and page address in the WhatsApp message", async () => {
    const html = await (await get("/products/redmi-note-14-pro-5g")).text();
    const m = html.match(/href="(https:\/\/wa\.me\/919876543210\?text=[^"]+)"/);
    expect(m).not.toBeNull();
    const text = decodeURIComponent(m![1]!.split("text=")[1]!.replace(/&amp;/g, "&"));
    expect(text).toContain("Redmi Note 14 Pro 5G (8 GB + 128 GB, Midnight Black)");
    expect(text).toContain("₹23,999");
    expect(text).toContain("http://localhost/products/redmi-note-14-pro-5g");
  });

  it("returns 404 for drafts, unknown and malformed product addresses", async () => {
    for (const path of ["/products/secret-draft", "/products/nope", "/products/Bad_Slug", "/products/a%2Fb"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(await res.text()).not.toContain("Secret Draft");
    }
  });

  it("shows a product with no photo, no variants and no colours without breaking", async () => {
    const res = await get("/products/no-price-yet");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Photo coming soon");
    expect(html).toContain("Ask for price");
    expect(html).not.toContain('"offers"');
  });

  it("escapes product text, in HTML and in JSON-LD", async () => {
    await addProduct({
      slug: "evil-product",
      name: `Evil </script><script>alert(1)</script> "Phone"`,
      tagline: "<img src=x onerror=alert(1)>",
      variants: [{ label: "<b>8</b>", mrp: 100, price: 100, stock: 1 }],
      colours: [{ name: "<i>Red</i>", swatch: "#ff0000" }, { name: "Blue" }],
    });
    const html = await (await get("/products/evil-product")).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>8</b>");
    expect(html).not.toContain("<i>Red</i>");
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]!);
    // No inline styles anywhere: the CSP forbids them.
    expect(html).not.toContain("style=");
    // Colours are text pills now; the swatch value never reaches the page as markup.
    expect(html).not.toContain("#ff0000\"><");
  });

  it("lists products, categories and last-change dates in the sitemap, without drafts", async () => {
    const xml = await (await get("/sitemap.xml")).text();
    expect(xml).toContain("<loc>http://localhost/products</loc>");
    expect(xml).toContain("<loc>http://localhost/category/smart-tvs</loc>");
    expect(xml).toContain("<loc>http://localhost/products/redmi-pad-2</loc>");
    expect(xml).toMatch(/<loc>http:\/\/localhost\/products\/redmi-pad-2<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    expect(xml).not.toContain("secret-draft");
  });

  it("shows new arrivals, collection tiles with counts and a moving strip of brand names on the home page", async () => {
    const html = await (await get("/")).text();
    expect(html).toContain("New arrivals");
    expect(html).toContain("Explore the showroom");
    expect(html).not.toContain("Our collections");
    expect(html).not.toContain('class="features"');
    expect(html).toContain('href="/category/mobiles"');
    expect(html).toContain('href="/collections/home-appliances"');
    expect(html).toContain('href="/category/audio-wearables"');
    expect(html).toContain("Audio &amp; wearables");
    // Gadgets & others: tablets and accessories together, not tablets alone.
    expect(html).toContain('href="/collections/gadgets"');
    expect(html).toContain('href="/category/tablets"');
    expect(html).toContain("/static/photos/col-home.jpg");
    // The showroom photo carries the visit card.
    expect(html).toMatch(/class="showroom"[\s\S]*?class="showroom-pic"[\s\S]*?Get directions/);
    expect(html).toMatch(/0 products<\/span><span class="bento-name">Smart TVs/);
    expect(html).toContain('href="/search"');
    expect(html).toContain('href="/cart"');
    expect(html).not.toContain("Secret Draft");
    expect(html).not.toContain('class="marquee');
    // The strip: one real list for people and search engines, one hidden copy that makes the loop endless.
    const strip = html.match(/<div class="brand-strip[^"]*"[\s\S]*?<\/section>/)![0];
    const rows = strip.match(/<ul class="brand-row"[^>]*>[\s\S]*?<\/ul>/g)!;
    expect(rows).toHaveLength(2);
    expect(rows[0]).not.toMatch(/^<ul[^>]*aria-hidden/);
    expect(rows[1]).toContain('aria-hidden="true"');
    expect(rows[1]).toContain('tabindex="-1"');
    expect(strip).toContain('href="/brands/xiaomi"'); // has products: a link
    expect(strip).toContain("<span>Whirlpool</span>"); // from Shop details, no products yet: plain text
    // The store CSP has no 'unsafe-inline': nothing may rely on a style attribute or inline script.
    expect(strip).not.toMatch(/\sstyle=|<script/);
  });

  it("keeps product pages cacheable and under the strict content security policy", async () => {
    const res = await get("/products/redmi-pad-2");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(res.headers.get("content-security-policy")).toContain("img-src 'self' data:");
  });
});
