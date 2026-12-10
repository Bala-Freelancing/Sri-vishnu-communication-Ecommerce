import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Dashboard, HomePick, ProductOption } from "../shared/home";
import { istDayStart } from "../shared/ist";
import type { AdminProduct } from "../shared/products";
import { compactRupees, niceCeil } from "../src/lib/chartScale";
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
let n = 0;
async function product(name: string, extra: Record<string, unknown> = {}) {
  const k = ++n;
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `home-uid-${k}-xxxxxxxx`,
      slug: `home-product-${k}`,
      name,
      categoryId: 1,
      brand: "Vivo",
      tagline: "",
      description: "",
      highlights: [],
      specs: [],
      status: "published",
      colours: [],
      variants: [{ id: null, label: "Base", mrpPaise: 1500000, pricePaise: 1200000, stock: 3 }],
      ...extra,
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
}
const json = async <T,>(res: Response) => (await res.json()) as T;
const homeHtml = async () => (await app.request(`${ORIGIN}/`, {}, ctx.env)).text();
const newArrivalsHtml = (html: string) => html.match(/New arrivals[\s\S]*?<\/section>/)![0];

describe("New arrivals control", () => {
  it("shows the newest products until the owner picks some, then the picks in the owner's order", async () => {
    const a = await product("Arrival A");
    const b = await product("Arrival B");
    const c = await product("Arrival C");
    const draft = await product("Arrival Draft", { status: "draft" });

    expect(newArrivalsHtml(await homeHtml())).toContain("Arrival C"); // automatic: newest first

    const set = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [b.id, a.id], expected: [] } });
    expect(set.status).toBe(200);
    expect((await json<HomePick[]>(set)).map((p) => p.name)).toEqual(["Arrival B", "Arrival A"]);
    const row = newArrivalsHtml(await homeHtml());
    expect(row).not.toContain("Arrival C");
    expect(row.indexOf("Arrival B")).toBeLessThan(row.indexOf("Arrival A"));

    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'home.new_arrivals_updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(audit!.details)).toEqual({ before: [], after: [b.id, a.id] });

    // A page that still shows the old row is told to reload instead of overwriting.
    const stale = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [c.id], expected: [] } });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");

    const withDraft = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [b.id, draft.id], expected: [b.id, a.id] } });
    expect(withDraft.status).toBe(400);
    const tooMany = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [1, 2, 3, 4, 5, 6, 7], expected: [b.id, a.id] } });
    expect(tooMany.status).toBe(400);
    const twice = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [a.id, a.id], expected: [b.id, a.id] } });
    expect(twice.status).toBe(400);

    // Clearing the row brings back the automatic list.
    const clear = await call(ctx.env, "/api/home/new-arrivals", { method: "PUT", cookie, body: { ids: [], expected: [b.id, a.id] } });
    expect(clear.status).toBe(200);
    expect(newArrivalsHtml(await homeHtml())).toContain("Arrival C");
  });

  it("offers only published products to pick, and needs the owner signed in", async () => {
    const options = await json<ProductOption[]>(await call(ctx.env, "/api/home/product-options", { cookie }));
    expect(options.some((o) => o.name === "Arrival A")).toBe(true);
    expect(options.some((o) => o.name === "Arrival Draft")).toBe(false);
    expect((await call(ctx.env, "/api/home/new-arrivals")).status).toBe(401);
    expect((await call(ctx.env, "/api/dashboard")).status).toBe(401);
  });
});

describe("moving banner from the Banners page", () => {
  it("puts a product in the banner and takes it out, with locking, checks and an audit row", async () => {
    const p = await product("Banner Phone");
    const now = Date.now();
    const add = await call(ctx.env, `/api/home/spotlight/${p.id}`, { method: "PUT", cookie, body: { spotlightFrom: now - HOUR, spotlightUntil: null, updatedAt: p.updatedAt } });
    expect(add.status).toBe(200);
    const added = await json<HomePick>(add);
    expect(added.spotlightFrom).toBe(now - HOUR);
    expect(await homeHtml()).toMatch(/class="spotlight"[\s\S]*Banner Phone/);

    const list = await json<HomePick[]>(await call(ctx.env, "/api/home/spotlight", { cookie }));
    expect(list.map((x) => x.name)).toEqual(["Banner Phone"]);

    // The product form open in another tab still has the old updatedAt.
    const stale = await call(ctx.env, `/api/home/spotlight/${p.id}`, { method: "PUT", cookie, body: { spotlightFrom: null, spotlightUntil: null, updatedAt: p.updatedAt } });
    expect(stale.status).toBe(409);
    const badWindow = await call(ctx.env, `/api/home/spotlight/${p.id}`, { method: "PUT", cookie, body: { spotlightFrom: now, spotlightUntil: now - HOUR, updatedAt: added.updatedAt } });
    expect(badWindow.status).toBe(400);

    const remove = await call(ctx.env, `/api/home/spotlight/${p.id}`, { method: "PUT", cookie, body: { spotlightFrom: null, spotlightUntil: null, updatedAt: added.updatedAt } });
    expect(remove.status).toBe(200);
    expect(await json<HomePick[]>(await call(ctx.env, "/api/home/spotlight", { cookie }))).toEqual([]);
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(audit!.details).toContain("spotlightFrom");

    const draft = await product("Banner Draft", { status: "draft" });
    const refused = await call(ctx.env, `/api/home/spotlight/${draft.id}`, { method: "PUT", cookie, body: { spotlightFrom: now, spotlightUntil: null, updatedAt: draft.updatedAt } });
    expect(refused.status).toBe(400);
    expect((await call(ctx.env, `/api/home/spotlight/999999`, { method: "PUT", cookie, body: { spotlightFrom: null, spotlightUntil: null, updatedAt: 1 } })).status).toBe(404);
  });
});

describe("dashboard", () => {
  it("counts orders by India day without cancelled ones, ranks products and reports store health", async () => {
    const p = await product("Dash Phone");
    const q = await product("Dash Watch", { variants: [], status: "published" });
    const variant = p.variants[0]!;
    const today = istDayStart(Date.now());
    const orders: [number, string, number, number][] = [
      // created_at, status, qty, product
      [today + HOUR, "new", 2, p.id],
      [today - HOUR, "completed", 1, p.id], // 11 pm yesterday, India time
      [today - 10 * 24 * HOUR, "confirmed", 1, p.id],
      [today + 2 * HOUR, "cancelled", 5, p.id],
      [today - 40 * 24 * HOUR, "completed", 1, p.id], // outside 30 days
    ];
    let k = 0;
    for (const [at, status, qty, productId] of orders) {
      k += 1;
      const total = qty * variant.pricePaise;
      const row = await ctx.env.DB.prepare(
        `INSERT INTO orders (uid, token, customer_name, customer_phone, status, total_paise, created_at, updated_at)
         VALUES (?1, ?2, 'Test', '9876543210', ?3, ?4, ?5, ?5) RETURNING id`,
      )
        .bind(`dash-order-${k}-xxxx`, `${"t".repeat(31)}${k}`, status, total, at)
        .first<{ id: number }>();
      await ctx.env.DB.prepare(
        "INSERT INTO order_items (order_id, variant_id, product_id, product_name, variant_label, qty, unit_price_paise, mrp_paise) VALUES (?1, ?2, ?3, 'Dash Phone', 'Base', ?4, ?5, ?6)",
      )
        .bind(row!.id, variant.id, productId, qty, variant.pricePaise, variant.mrpPaise)
        .run();
    }

    const d = await json<Dashboard>(await call(ctx.env, "/api/dashboard", { cookie }));
    expect(d.sales.today).toEqual({ orders: 1, valuePaise: 2400000 });
    expect(d.sales.week).toEqual({ orders: 2, valuePaise: 3600000 });
    expect(d.sales.month).toEqual({ orders: 3, valuePaise: 4800000 });
    expect(d.daily).toHaveLength(30);
    expect(d.daily.at(-1)).toMatchObject({ orders: 1, valuePaise: 2400000 });
    expect(d.daily.at(-2)).toMatchObject({ orders: 1, valuePaise: 1200000 });
    expect(d.daily.reduce((s, x) => s + x.orders, 0)).toBe(3);
    expect(d.topProducts[0]).toEqual({ productId: p.id, name: "Dash Phone", qty: 4, valuePaise: 4800000 });

    expect(d.health.noPrice).toBeGreaterThanOrEqual(1); // Dash Watch has no versions
    expect(d.health.noPhoto).toBeGreaterThanOrEqual(2);
    expect(d.health.drafts).toBeGreaterThanOrEqual(1);
    expect(d.health.banner.picked).toBe(false);
    expect(d.health.newArrivals).toEqual({ picked: false, count: 0 });
    expect(q.id).toBeGreaterThan(0);
  });
});

describe("dashboard chart scale", () => {
  it("rounds the top gridline up to a clean amount and writes rupees the Indian way", () => {
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(20_700_000)).toBe(25_000_000);
    expect(niceCeil(30_000_000)).toBe(30_000_000);
    expect(compactRupees(95_000)).toBe("₹950");
    expect(compactRupees(1_250_000)).toBe("₹12.5K");
    expect(compactRupees(12_500_000)).toBe("₹1.25L");
    expect(compactRupees(1_500_000_000)).toBe("₹1.5Cr");
  });
});
