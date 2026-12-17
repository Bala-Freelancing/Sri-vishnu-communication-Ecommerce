import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HeroSlide } from "../shared/hero";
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

const HOUR = 3_600_000;
const JPEG = (seed: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 64 }, (_, i) => (i + seed) % 251)]);

async function upload(seed: number): Promise<string> {
  const res = await app.request(`${ORIGIN}/api/media`, { method: "POST", headers: { "Content-Type": "image/jpeg", Origin: ORIGIN, Cookie: cookie }, body: JPEG(seed) }, ctx.env);
  expect(res.status).toBe(201);
  return ((await res.json()) as { key: string }).key;
}

let n = 0;
async function product(extra: Record<string, unknown> = {}): Promise<AdminProduct> {
  const k = ++n;
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `hero-product-${k}-xxxxxxxx`,
      slug: `hero-product-${k}`,
      name: `Hero Phone ${k}`,
      categoryId: 1,
      brand: "Vivo",
      tagline: "Its own tagline",
      description: "",
      highlights: [],
      specs: [],
      status: "published",
      colours: [],
      variants: [{ id: null, label: "8 GB", mrpPaise: 3000000, pricePaise: 2499900, stock: 3 }],
      ...extra,
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
}

let u = 0;
const slide = (kind: "post" | "product", extra: Record<string, unknown> = {}) => ({
  uid: `hero-uid-${++u}-xxxxxxxx`,
  kind,
  productId: null,
  imageKey: "",
  imageTallKey: "",
  imageAlt: "",
  headline: "",
  subtext: "",
  buttonLabel: "",
  link: "",
  isActive: true,
  showFrom: null,
  showUntil: null,
  ...extra,
});

const create = (body: Record<string, unknown>) => call(ctx.env, "/api/hero", { cookie, body });
async function createOk(body: Record<string, unknown>): Promise<HeroSlide> {
  const res = await create(body);
  expect(res.status).toBe(201);
  return (await res.json()) as HeroSlide;
}
const home = async () => (await app.request(`${ORIGIN}/`, {}, ctx.env)).text();
const topBanner = (html: string) => html.match(/<section class="cat-hero"[\s\S]*?<\/section>/)![0];
const fields = (h: HeroSlide) => {
  const { id: _i, uid: _u, kind: _k, productName: _n, productPublished: _p, position: _s, ...rest } = h;
  return rest;
};

describe("top banner from admin", () => {
  it("shows the category banners while there is none, then the owner's picture and product in order", async () => {
    expect(topBanner(await home()).match(/class="cat-slide"/g)).toHaveLength(9);

    const wide = await upload(1);
    const tall = await upload(2);
    const post = await createOk(slide("post", { imageKey: wide, imageTallKey: tall, imageAlt: "Pongal offer on phones", headline: "Pongal offer", buttonLabel: "Shop now", link: "/category/mobiles" }));
    expect(post.position).toBe(1);
    const p = await product();
    await createOk(slide("product", { productId: p.id }));

    const hero = topBanner(await home());
    expect(hero).toContain('aria-label="Featured"');
    expect(hero).not.toContain("Shop by category");
    expect(hero.match(/class="cat-slide/g)).toHaveLength(2);
    // The picture, its phone cut and its link.
    expect(hero).toContain(`srcset="/media/${tall}"`);
    expect(hero).toContain(`src="/media/${wide}"`);
    expect(hero).toContain('href="/category/mobiles"');
    expect(hero).toContain("Shop now");
    // The product, filled in from the product itself.
    expect(hero).toContain(`href="/products/${p.slug}"`);
    expect(hero).toContain("Hero Phone");
    expect(hero).toContain("Its own tagline");
    expect(hero).toContain("₹24,999");
    expect(hero).toContain("You save ₹5,001");
    expect(hero).toContain("View product");
    expect(hero.indexOf("Pongal offer")).toBeLessThan(hero.indexOf("Hero Phone"));
    expect(hero).not.toMatch(/\sstyle=/);
    expect(hero.match(/loading="eager"/g)).toHaveLength(1);

    // Reordered: the product first. The list must be complete, or it is refused.
    const list = (await (await call(ctx.env, "/api/hero", { cookie })).json()) as HeroSlide[];
    const ids = list.map((h) => h.id).reverse();
    expect((await call(ctx.env, "/api/hero/order", { method: "PUT", cookie, body: { ids: ids.slice(0, 1) } })).status).toBe(409);
    expect((await call(ctx.env, "/api/hero/order", { method: "PUT", cookie, body: { ids } })).status).toBe(200);
    const again = topBanner(await home());
    expect(again.indexOf("Hero Phone")).toBeLessThan(again.indexOf("Pongal offer"));

    const actions = await ctx.env.DB.prepare("SELECT action FROM audit_log WHERE action LIKE 'hero.%' ORDER BY id").all<{ action: string }>();
    expect(actions.results.map((r) => r.action)).toEqual(["hero.created", "hero.created", "hero.reordered"]);
  });

  it("saves the same form once, and refuses incomplete or unsafe banners", async () => {
    const key = await upload(3);
    const body = slide("post", { imageKey: key });
    const first = await create(body);
    expect(first.status).toBe(201);
    const second = await create(body);
    expect(second.status).toBe(200);
    expect(((await second.json()) as HeroSlide).id).toBe(((await first.json()) as HeroSlide).id);

    const refused = async (b: Record<string, unknown>, field: string) => {
      const res = await create(b);
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: { fields: Record<string, string[]> } };
      expect(Object.keys(json.error.fields)).toContain(field);
    };
    await refused(slide("post"), "imageKey");
    await refused(slide("product"), "productId");
    await refused(slide("product", { productId: 999_999 }), "productId");
    await refused(slide("post", { imageKey: key, link: "https://evil.example/" }), "link");
    await refused(slide("post", { imageKey: key, link: "//evil.example" }), "link");
    await refused(slide("post", { imageKey: key, link: "/products/x?next=//evil" }), "link");
    // A picture that was never uploaded.
    await refused(slide("post", { imageKey: `${"a".repeat(32)}.jpg` }), "imageKey");
    await refused(slide("post", { imageKey: key, showFrom: Date.now(), showUntil: Date.now() - HOUR }), "showUntil");
    const p = await product();
    await refused(slide("product", { productId: p.id, imageKey: key }), "imageKey");
    await refused(slide("product", { productId: p.id, link: "/products" }), "link");
  });

  it("hides switched-off, scheduled, ended and unpublished banners, and edits with locking", async () => {
    await ctx.env.DB.prepare("DELETE FROM hero_slides").run();
    const now = Date.now();
    const key = await upload(4);
    const draft = await product({ status: "draft", name: "Draft Phone" });
    await createOk(slide("product", { productId: draft.id }));
    await createOk(slide("post", { imageKey: key, headline: "Later", showFrom: now + HOUR }));
    await createOk(slide("post", { imageKey: key, headline: "Over", showUntil: now - 1000, showFrom: now - HOUR }));
    const off = await createOk(slide("post", { imageKey: key, headline: "Switched off", isActive: false }));
    // Nothing live: the category banners come back.
    expect(topBanner(await home()).match(/class="cat-slide"/g)).toHaveLength(9);

    const on = await call(ctx.env, `/api/hero/${off.id}`, { method: "PUT", cookie, body: { ...fields(off), isActive: true } });
    expect(on.status).toBe(200);
    // One slide: no tabs or arrows to drive.
    const hero = topBanner(await home());
    expect(hero).toContain("Switched off");
    expect(hero).not.toContain("Draft Phone");
    expect(hero).not.toContain("Later");
    expect(hero).not.toContain('class="spot-nav"');
    // No phone picture: phones show the wide one whole.
    expect(hero).toContain('class="cat-slide no-tall can-zoom"');

    // The other tab still has the old version.
    const stale = await call(ctx.env, `/api/hero/${off.id}`, { method: "PUT", cookie, body: { ...fields(off), headline: "Stale" } });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'hero.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(audit!.details).toContain("isActive");
  });

  it("deletes a banner, keeping a picture another banner still uses", async () => {
    await ctx.env.DB.prepare("DELETE FROM hero_slides").run();
    const shared = await upload(5);
    const own = await upload(6);
    const a = await createOk(slide("post", { imageKey: shared, imageTallKey: own }));
    await createOk(slide("post", { imageKey: shared }));
    expect((await call(ctx.env, `/api/hero/${a.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA!.head(shared)).not.toBeNull();
    expect(await ctx.env.MEDIA!.head(own)).toBeNull();
    expect((await call(ctx.env, `/api/hero/${a.id}`, { cookie })).status).toBe(404);
    const audit = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'hero.deleted'").first<{ n: number }>();
    expect(audit!.n).toBe(1);
  });

  it("is for the owner only", async () => {
    expect((await call(ctx.env, "/api/hero")).status).toBe(401);
    expect((await call(ctx.env, "/api/hero", { body: slide("post") })).status).toBe(401);
  });
});
