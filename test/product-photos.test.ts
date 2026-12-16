import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MEDIA_KEY } from "../shared/banners";
import type { AdminProduct } from "../shared/products";
import { app } from "../worker/app";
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

const JPEG = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 64 }, (_, i) => (i * n) % 251)]);
let up = 0;
async function uploadKey(): Promise<string> {
  const res = await app.request(`${ORIGIN}/api/media`, { method: "POST", headers: { Origin: ORIGIN, Cookie: cookie, "Content-Type": "image/jpeg" }, body: JPEG(++up) }, ctx.env);
  expect(res.status).toBe(201);
  return ((await res.json()) as { key: string }).key;
}

let n = 0;
const base = (extra: Record<string, unknown> = {}) => ({
  name: `Photo Phone ${++n}`,
  categoryId: 1,
  brand: "Samsung",
  tagline: "",
  description: "",
  highlights: [],
  specs: [],
  status: "published",
  colours: [],
  variants: [{ id: null, label: "Standard", mrpPaise: 1000000, pricePaise: 900000, stock: 3 }],
  ...extra,
});
async function create(extra: Record<string, unknown> = {}, env = ctx.env) {
  const k = ++n;
  return call(env, "/api/products", { cookie, body: { ...base(extra), uid: `photo-uid-${k}-xxxxxxxx`, slug: `photo-phone-${k}` } });
}
const edit = (p: AdminProduct, extra: Record<string, unknown>) =>
  call(ctx.env, `/api/products/${p.id}`, { method: "PUT", cookie, body: { ...base({ name: p.name }), updatedAt: p.updatedAt, ...extra } });

describe("product photos", () => {
  it("saves photos in order with their descriptions and shows them in the store", async () => {
    const [a, b] = [await uploadKey(), await uploadKey()];
    const res = await create({ images: [{ key: a, alt: "Front" }, { key: b, alt: "Back" }] });
    expect(res.status).toBe(201);
    const p = (await res.json()) as AdminProduct;
    expect(p.images).toEqual([{ key: a, alt: "Front" }, { key: b, alt: "Back" }]);
    const html = await (await app.request(`${ORIGIN}/products/${p.slug}`, {}, ctx.env)).text();
    expect(html).toContain(`src="/media/${a}"`);
    expect(html.indexOf(`/media/${a}`)).toBeLessThan(html.indexOf(`/media/${b}`));
    expect(html).toContain('alt="Front"');
    expect(html).toContain("data-thumb=");
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.created' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(audit!.details).photos).toBe(2);
  });

  it("reorders and removes photos, deleting files nothing uses any more", async () => {
    const [a, b, c] = [await uploadKey(), await uploadKey(), await uploadKey()];
    const p = (await (await create({ images: [{ key: a, alt: "" }, { key: b, alt: "" }] })).json()) as AdminProduct;
    const res = await edit(p, { images: [{ key: b, alt: "Now first" }, { key: c, alt: "" }] });
    expect(res.status).toBe(200);
    const after = (await res.json()) as AdminProduct;
    expect(after.images.map((i) => i.key)).toEqual([b, c]);
    expect(after.images[0]!.alt).toBe("Now first");
    expect(await ctx.env.MEDIA.head(a)).toBeNull();
    expect(await ctx.env.MEDIA.head(b)).not.toBeNull();
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(audit!.details).photos).toEqual({ before: [a, b], after: [b, c] });
  });

  it("keeps the photos when an older admin page sends no photo list", async () => {
    const a = await uploadKey();
    const p = (await (await create({ images: [{ key: a, alt: "Keep me" }] })).json()) as AdminProduct;
    const res = await edit(p, { tagline: "Edited elsewhere" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as AdminProduct).images).toEqual([{ key: a, alt: "Keep me" }]);
  });

  it("refuses a photo that was never uploaded, a bad name, a video, or the same photo twice", async () => {
    const a = await uploadKey();
    const missing = await create({ images: [{ key: "0123456789abcdef0123456789abcdef.jpg", alt: "" }] });
    expect(missing.status).toBe(400);
    expect(await errorCode(missing)).toBe("VALIDATION");
    for (const key of ["../secret.jpg", "0123456789abcdef0123456789abcdef.mp4", "ABCDEF0123456789abcdef0123456789.jpg"]) {
      expect((await create({ images: [{ key, alt: "" }] })).status).toBe(400);
    }
    expect((await create({ images: [{ key: a, alt: "" }, { key: a, alt: "" }] })).status).toBe(400);
    expect((await create({ images: Array.from({ length: 9 }, () => ({ key: a, alt: "" })) })).status).toBe(400);
  });

  it("does not change photos when another tab saved first", async () => {
    const [a, b] = [await uploadKey(), await uploadKey()];
    const p = (await (await create({ images: [{ key: a, alt: "" }] })).json()) as AdminProduct;
    expect((await edit(p, { images: [{ key: b, alt: "" }] })).status).toBe(200);
    const stale = await edit(p, { images: [] });
    expect(stale.status).toBe(409);
    const now = (await (await call(ctx.env, `/api/products/${p.id}`, { cookie })).json()) as AdminProduct;
    expect(now.images.map((i) => i.key)).toEqual([b]);
  });

  it("explains that storage is off instead of saving a photo it cannot check", async () => {
    const off = { ...ctx.env, MEDIA: undefined } as unknown as typeof ctx.env;
    const res = await create({ images: [{ key: "0123456789abcdef0123456789abcdef.jpg", alt: "" }] }, off);
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("STORAGE_OFF");
    expect((await create({}, off)).status).toBe(201);
  });
});

describe("starter catalogue", () => {
  const ROOT = path.resolve(__dirname, "..");
  const sql = () => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "seed-catalogue.mjs"), "--sql"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    return r.stdout;
  };
  /** Runs the generated SQL statement by statement, like `wrangler d1 execute --file`. */
  async function run(text: string) {
    const statements = text
      .split(/;\n/)
      .map((s) => s.replace(/^--.*$/gm, "").trim())
      .filter(Boolean);
    for (const st of statements) await ctx.env.DB.prepare(st).run();
  }
  const catalogue = JSON.parse(readFileSync(path.join(ROOT, "seed", "catalogue", "catalogue.json"), "utf8")) as {
    products: { slug: string; images: [string, string][]; retiredImages?: string[]; versions: { label: string; mrp: number; price: number }[] }[];
  };

  it("has a photo file for every entry, with names the media route accepts", () => {
    const text = sql();
    for (const key of text.match(/\/media\/[^']+/g) ?? []) expect(MEDIA_KEY.test(key.slice(7))).toBe(true);
    for (const p of catalogue.products) for (const [file] of p.images) expect(readFileSync(path.join(ROOT, "seed", "catalogue", "images", file)).byteLength).toBeGreaterThan(10_000);
  });

  it("adds every product with one priced version and publishes it, once, and never touches the owner's products", async () => {
    // The owner already has a product with one of the catalogue's web addresses.
    await ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, category_id, status, created_at, updated_at) VALUES ('owner-own-xxxxxx','jbl-flip-6','My own JBL listing',4,'published',1,1)").run();
    // An earlier run left two starter drafts: one the owner has since edited, one untouched.
    const cat = await ctx.env.DB.prepare("SELECT id FROM categories WHERE slug = 'mobiles'").first<{ id: number }>();
    for (const [slug, updated] of [["oneplus-13r", 2], ["vivo-v50", 1]] as const) {
      await ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, category_id, status, created_at, updated_at) VALUES (?1, ?2, ?2, ?3, 'draft', 1, ?4)")
        .bind(`starter-${slug}`, slug, cat!.id, updated)
        .run();
    }
    // The owner's save of oneplus-13r is in the audit log, as every admin save is.
    const owner = await ctx.env.DB.prepare("SELECT id FROM users LIMIT 1").first<{ id: number }>();
    await ctx.env.DB.prepare("INSERT INTO audit_log (created_at, user_id, action, details) SELECT 2, ?1, 'product.updated', json_object('id', id) FROM products WHERE slug = 'oneplus-13r'").bind(owner!.id).run();
    const text = sql();
    await run(text);
    await run(text);
    const starter = await ctx.env.DB.prepare("SELECT COUNT(*) AS n, SUM(status = 'published') AS live FROM products WHERE uid LIKE 'starter-%'").first<{ n: number; live: number }>();
    expect(starter).toEqual({ n: catalogue.products.length - 1, live: catalogue.products.length - 2 });
    // The edited draft is left alone: no version, still a draft.
    expect(await ctx.env.DB.prepare("SELECT p.status, COUNT(v.id) AS versions FROM products p LEFT JOIN product_variants v ON v.product_id = p.id WHERE p.slug = 'oneplus-13r'").first()).toEqual({ status: "draft", versions: 0 });
    // The untouched draft from the earlier run got its price and went live.
    expect(await ctx.env.DB.prepare("SELECT status FROM products WHERE slug = 'vivo-v50'").first()).toEqual({ status: "published" });
    // One version each, priced from the catalogue in paise, stock 5.
    const versions = await ctx.env.DB.prepare("SELECT COUNT(*) AS n, MIN(stock) AS lo, MAX(stock) AS hi, SUM(price_paise > mrp_paise) AS bad FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.uid LIKE 'starter-%'").first();
    expect(versions).toEqual({ n: catalogue.products.length - 2, lo: 5, hi: 5, bad: 0 });
    const s25 = catalogue.products.find((p) => p.slug === "samsung-galaxy-s25-ultra")!;
    expect(await ctx.env.DB.prepare("SELECT label, mrp_paise, price_paise FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug = 'samsung-galaxy-s25-ultra'").first()).toEqual({
      label: s25.versions[0]!.label,
      mrp_paise: s25.versions[0]!.mrp * 100,
      price_paise: s25.versions[0]!.price * 100,
    });
    const own = await ctx.env.DB.prepare("SELECT name, status FROM products WHERE slug = 'jbl-flip-6'").first();
    expect(own).toEqual({ name: "My own JBL listing", status: "published" });
    const images = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM product_images i JOIN products p ON p.id = i.product_id WHERE p.uid LIKE 'starter-%'").first<{ n: number }>();
    const expected = catalogue.products.filter((p) => p.slug !== "jbl-flip-6").reduce((sum, p) => sum + p.images.length, 0);
    expect(images!.n).toBe(expected);
    // Audit: one "created" per new product, one "priced and published" per product that went live.
    const created = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'product.created' AND details LIKE '%starter-catalogue%'").first<{ n: number }>();
    expect(created!.n).toBe(catalogue.products.length - 3);
    const priced = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'product.updated' AND details LIKE '%starter-catalogue%' AND details LIKE '%\"version\"%'").first<{ n: number }>();
    expect(priced!.n).toBe(catalogue.products.length - 2);
    // Corrected words reach the untouched earlier draft, never the one the owner saved.
    const corrected = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' AND details LIKE '%starter words corrected%'").all<{ details: string }>();
    expect(corrected.results.map((r) => JSON.parse(r.details).uid)).toEqual(["starter-vivo-v50"]);
    expect(await ctx.env.DB.prepare("SELECT tagline FROM products WHERE slug = 'oneplus-13r'").first()).toEqual({ tagline: "" });
    // Live in the store with its price.
    const page = await app.request(`${ORIGIN}/products/samsung-galaxy-s25-ultra`, {}, ctx.env);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("₹94,999");
  });

  it("replaces the earlier starter photos, but never when the owner has added photos", async () => {
    const photos = (slug: string) =>
      ctx.env.DB.prepare("SELECT i.src FROM product_images i JOIN products p ON p.id = i.product_id WHERE p.slug = ?1 ORDER BY i.position, i.id")
        .bind(slug)
        .all<{ src: string }>()
        .then((r) => r.results.map((x) => x.src));
    const entry = (slug: string) => catalogue.products.find((p) => p.slug === slug)!;
    const setPhotos = async (slug: string, srcs: string[]) => {
      await ctx.env.DB.prepare("DELETE FROM product_images WHERE product_id = (SELECT id FROM products WHERE slug = ?1)").bind(slug).run();
      for (const [i, src] of srcs.entries()) {
        await ctx.env.DB.prepare("INSERT INTO product_images (product_id, src, alt, position) SELECT id, ?2, '', ?3 FROM products WHERE slug = ?1").bind(slug, src, i).run();
      }
    };
    // A live starter product still showing last release's starter photos…
    const phone = entry("apple-iphone-16");
    expect(phone.retiredImages?.length).toBeGreaterThan(0);
    await setPhotos("apple-iphone-16", phone.retiredImages!);
    // …and one where the owner has added a photo of their own next to the starter one.
    const clip = entry("jbl-clip-5");
    const owned = [clip.retiredImages![0]!, "/media/0123456789abcdef0123456789abcdef.jpg"];
    await setPhotos("jbl-clip-5", owned);

    const text = sql();
    await run(text);
    await run(text);
    const after = await photos("apple-iphone-16");
    expect(after).toHaveLength(phone.images.length);
    for (const src of phone.retiredImages!) expect(after).not.toContain(src);
    expect(await photos("jbl-clip-5")).toEqual(owned);
    const audit = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE details LIKE '%starter photos replaced%' AND details LIKE '%apple-iphone-16%'").first<{ n: number }>();
    expect(audit!.n).toBe(1);
  });

  it("opens the catalogue products in the admin with their photos", async () => {
    const row = await ctx.env.DB.prepare("SELECT id FROM products WHERE uid = 'starter-samsung-galaxy-s25-ultra'").first<{ id: number }>();
    const p = (await (await call(ctx.env, `/api/products/${row!.id}`, { cookie })).json()) as AdminProduct;
    expect(p.status).toBe("published");
    expect(p.variants).toHaveLength(1);
    expect(p.images).toHaveLength(2);
    expect(p.specs.length).toBeGreaterThan(0);
  });
});
