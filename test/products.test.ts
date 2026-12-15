import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminProduct, ProductRow } from "../shared/products";
import { app } from "../worker/app";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
  await ctx.env.DB.prepare("UPDATE shop_settings SET whatsapp_number = '919876543210' WHERE id = 1").run();
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
const uid = () => `product-uid-${++n}-xxxxxxxx`;
const variant = (label: string, mrpPaise: number, pricePaise: number, stock: number, id: number | null = null) => ({ id, label, mrpPaise, pricePaise, stock });

function body(extra: Record<string, unknown> = {}) {
  return {
    name: "Redmi Note 14 Pro 5G",
    categoryId: 1,
    brand: "Redmi",
    tagline: "200 MP camera",
    description: "",
    highlights: ["6.67 inch AMOLED"],
    specs: [{ label: "Battery", value: "5110 mAh" }],
    status: "published",
    variants: [variant("8 GB + 128 GB", 2999900, 2699900, 5)],
    colours: [{ id: null, name: "Black", swatch: "#111111" }],
    ...extra,
  };
}

const create = (extra: Record<string, unknown> = {}, extraTop: Record<string, unknown> = {}) =>
  call(ctx.env, "/api/products", { cookie, body: { ...body(extra), uid: uid(), slug: `phone-${n + 1}`, ...extraTop } });
const createOk = async (extra: Record<string, unknown> = {}, extraTop: Record<string, unknown> = {}) => {
  const res = await create(extra, extraTop);
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
};
const save = (p: AdminProduct, extra: Record<string, unknown> = {}, updatedAt = p.updatedAt) =>
  call(ctx.env, `/api/products/${p.id}`, {
    cookie,
    method: "PUT",
    body: { ...body({ variants: p.variants, colours: p.colours }), ...extra, updatedAt },
  });
const saveOk = async (p: AdminProduct, extra: Record<string, unknown> = {}) => {
  const res = await save(p, extra);
  expect(res.status).toBe(200);
  return (await res.json()) as AdminProduct;
};
const fetchOne = async (id: number) => (await (await call(ctx.env, `/api/products/${id}`, { cookie })).json()) as AdminProduct;
const audits = async (action: string) =>
  (await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?1").bind(action).first<{ n: number }>())!.n;
const store = (path: string) => app.request(`${ORIGIN}${path}`, {}, ctx.env);

describe("products API access", () => {
  it("needs a signed-in owner and the site's own origin", async () => {
    expect((await call(ctx.env, "/api/products")).status).toBe(401);
    expect((await call(ctx.env, "/api/products", { body: { ...body(), uid: uid(), slug: "x-phone" } })).status).toBe(401);
    expect((await call(ctx.env, "/api/products", { cookie, origin: "https://evil.example", body: { ...body(), uid: uid(), slug: "x-phone" } })).status).toBe(403);
  });
});

describe("adding a product", () => {
  it("saves the product, its versions and colours, and an audit row, together", async () => {
    const before = await audits("product.created");
    const p = await createOk({ variants: [variant("8 GB + 128 GB", 2999900, 2699900, 5), variant("12 GB + 256 GB", 3299900, 3299900, 0)] }, { slug: "redmi-note-14-pro-5g" });
    expect(p.slug).toBe("redmi-note-14-pro-5g");
    expect(p.variants.map((v) => [v.label, v.pricePaise, v.stock])).toEqual([
      ["8 GB + 128 GB", 2699900, 5],
      ["12 GB + 256 GB", 3299900, 0],
    ]);
    expect(p.colours).toHaveLength(1);
    expect(await audits("product.created")).toBe(before + 1);
  });

  it("returns the first result when the same form is saved twice", async () => {
    const payload = { ...body({ name: "Twice Phone" }), uid: uid(), slug: "twice-phone" };
    const first = await call(ctx.env, "/api/products", { cookie, body: payload });
    const second = await call(ctx.env, "/api/products", { cookie, body: payload });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(((await second.json()) as AdminProduct).id).toBe(((await first.json()) as AdminProduct).id);
    const count = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE slug = 'twice-phone'").first<{ n: number }>();
    expect(count!.n).toBe(1);
  });

  it("refuses a web address another product already uses, without keeping a half product", async () => {
    await createOk({}, { slug: "taken-address" });
    const res = await create({ name: "Other" }, { slug: "taken-address" });
    expect(res.status).toBe(409);
    const left = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE name = 'Other'").first<{ n: number }>();
    expect(left!.n).toBe(0);
  });

  it.each([
    ["a selling price above the MRP", { variants: [variant("8 GB", 100000, 200000, 1)] }],
    ["a price of zero", { variants: [variant("8 GB", 100000, 0, 1)] }],
    ["negative stock", { variants: [variant("8 GB", 100000, 100000, -1)] }],
    ["a fractional price", { variants: [variant("8 GB", 100000.5, 100000, 1)] }],
    ["two versions with the same name", { variants: [variant("8 GB", 100000, 100000, 1), variant("8 gb", 100000, 100000, 1)] }],
    ["two colours with the same name", { colours: [{ id: null, name: "Blue", swatch: "" }, { id: null, name: "blue", swatch: "" }] }],
    ["a swatch that is not a hex colour", { colours: [{ id: null, name: "Blue", swatch: "red" }] }],
    ["a blank name", { name: "   " }],
    ["a category that does not exist", { categoryId: 99 }],
    ["too many versions", { variants: Array.from({ length: 21 }, (_, i) => variant(`V${i}`, 100000, 100000, 1)) }],
  ])("rejects %s", async (_label, extra) => {
    const res = await create(extra);
    expect(res.status).toBe(400);
  });

  it("rejects a malformed web address and a bad id", async () => {
    expect((await create({}, { slug: "Has Spaces" })).status).toBe(400);
    expect((await call(ctx.env, "/api/products/abc", { cookie })).status).toBe(404);
    expect((await call(ctx.env, "/api/products/999999", { cookie })).status).toBe(404);
    expect(await errorCode(await call(ctx.env, "/api/products/999999", { cookie }))).toBe("NOT_FOUND");
  });
});

describe("editing a product", () => {
  it("changes details and writes one audit row with what changed", async () => {
    const p = await createOk({}, { slug: "edit-details" });
    const before = await audits("product.updated");
    const next = await saveOk(p, { tagline: "New tagline", status: "draft" });
    expect(next.tagline).toBe("New tagline");
    expect(next.status).toBe("draft");
    expect(next.updatedAt).toBeGreaterThan(p.updatedAt);
    expect(await audits("product.updated")).toBe(before + 1);
    const row = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(row!.details).toContain("New tagline");
  });

  it("keeps the slug, even if the form tries to send another", async () => {
    const p = await createOk({}, { slug: "slug-stays" });
    const next = await saveOk(p, { slug: "something-else" });
    expect(next.slug).toBe("slug-stays");
  });

  it("records price and stock changes of a version in the audit entry", async () => {
    const p = await createOk({}, { slug: "price-audit" });
    const v = p.variants[0]!;
    await saveOk(p, { variants: [{ ...v, pricePaise: 2599900, stock: 2 }] });
    const row = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'product.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(row!.details).toContain("2599900");
    expect((await fetchOne(p.id)).variants[0]).toMatchObject({ pricePaise: 2599900, stock: 2 });
  });

  it("adds a version, renames one and keeps their order", async () => {
    const p = await createOk({}, { slug: "add-version" });
    const next = await saveOk(p, { variants: [{ ...p.variants[0]!, label: "8 GB + 128 GB (new)" }, variant("12 GB + 256 GB", 3299900, 3199900, 3)] });
    expect(next.variants.map((v) => v.label)).toEqual(["8 GB + 128 GB (new)", "12 GB + 256 GB"]);
    expect(next.variants[0]!.id).toBe(p.variants[0]!.id);
  });

  it("hides a removed version instead of deleting it, and lets its name be used again", async () => {
    const p = await createOk({ variants: [variant("A", 100000, 100000, 1), variant("B", 200000, 200000, 1)] }, { slug: "remove-version" });
    const a = p.variants[0]!;
    const next = await saveOk(p, { variants: [p.variants[1]!] });
    expect(next.variants.map((v) => v.label)).toEqual(["B"]);
    const kept = await ctx.env.DB.prepare("SELECT is_active FROM product_variants WHERE id = ?1").bind(a.id).first<{ is_active: number }>();
    expect(kept!.is_active).toBe(0);
    const again = await saveOk(next, { variants: [next.variants[0]!, variant("A", 100000, 100000, 4)] });
    expect(again.variants.map((v) => v.label)).toEqual(["B", "A"]);
  });

  it("adds, renames and removes colours", async () => {
    const p = await createOk({}, { slug: "colours" });
    const added = await saveOk(p, { colours: [{ ...p.colours[0]!, name: "Midnight Black" }, { id: null, name: "Blue", swatch: "#0071e3" }] });
    expect(added.colours.map((c) => c.name)).toEqual(["Midnight Black", "Blue"]);
    const removed = await saveOk(added, { colours: [added.colours[1]!] });
    expect(removed.colours.map((c) => c.name)).toEqual(["Blue"]);
  });

  it("refuses a save made from an old copy, changes nothing and writes no audit row", async () => {
    const p = await createOk({}, { slug: "stale" });
    await saveOk(p, { tagline: "Tab one" });
    const before = await audits("product.updated");
    const res = await save(p, { tagline: "Tab two" });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("CONFLICT");
    expect((await fetchOne(p.id)).tagline).toBe("Tab one");
    expect(await audits("product.updated")).toBe(before);
  });

  it("refuses a stale save that also adds versions or colours, so nothing leaks in", async () => {
    const p = await createOk({}, { slug: "stale-children" });
    await saveOk(p, { tagline: "Fresh" });
    const res = await save(p, { variants: [...p.variants, variant("Extra", 100000, 100000, 1)], colours: [...p.colours, { id: null, name: "Red", swatch: "" }] });
    expect(res.status).toBe(409);
    const now = await fetchOne(p.id);
    expect(now.variants).toHaveLength(1);
    expect(now.colours).toHaveLength(1);
  });

  it("refuses a form that names a version another tab already removed", async () => {
    const p = await createOk({ variants: [variant("A", 100000, 100000, 1), variant("B", 200000, 200000, 1)] }, { slug: "ghost-version" });
    const next = await saveOk(p, { variants: [p.variants[1]!] });
    const res = await save(next, { variants: [p.variants[0]!, p.variants[1]!] });
    expect(res.status).toBe(409);
  });

  it("refuses a version that belongs to a different product", async () => {
    const one = await createOk({}, { slug: "owner-one" });
    const two = await createOk({}, { slug: "owner-two" });
    const res = await save(two, { variants: [{ ...one.variants[0]!, label: "Hijack" }] });
    expect(res.status).toBe(409);
    expect((await fetchOne(one.id)).variants[0]!.label).toBe("8 GB + 128 GB");
  });

  it("maps a name clash with a hidden or existing version to a field error", async () => {
    const p = await createOk({ variants: [variant("A", 100000, 100000, 1), variant("B", 200000, 200000, 1)] }, { slug: "clash" });
    const res = await save(p, { variants: [p.variants[0]!, { ...p.variants[1]!, label: "A" }] });
    expect(res.status).toBe(400);
  });

  it("rejects an update for a product that does not exist", async () => {
    const res = await call(ctx.env, "/api/products/999999", { cookie, method: "PUT", body: { ...body(), updatedAt: 1 } });
    expect(res.status).toBe(404);
  });
});

describe("the list", () => {
  it("shows cheapest price, stock and status, and filters", async () => {
    await createOk({ name: "Listed Tablet", categoryId: 2, status: "draft", variants: [variant("64 GB", 1500000, 1400000, 2), variant("128 GB", 1800000, 1700000, 3)] }, { slug: "listed-tablet" });
    const all = (await (await call(ctx.env, "/api/products", { cookie })).json()) as ProductRow[];
    const row = all.find((r) => r.slug === "listed-tablet")!;
    expect(row).toMatchObject({ categoryName: "Tablets", status: "draft", variantCount: 2, fromPricePaise: 1400000, totalStock: 5 });

    const tablets = (await (await call(ctx.env, "/api/products?category=2", { cookie })).json()) as ProductRow[];
    expect(tablets.every((r) => r.categoryName === "Tablets")).toBe(true);
    const drafts = (await (await call(ctx.env, "/api/products?status=draft", { cookie })).json()) as ProductRow[];
    expect(drafts.every((r) => r.status === "draft")).toBe(true);
    const found = (await (await call(ctx.env, "/api/products?q=listed%20tab", { cookie })).json()) as ProductRow[];
    expect(found.map((r) => r.slug)).toContain("listed-tablet");
  });

  it("treats search characters as plain text", async () => {
    const wild = (await (await call(ctx.env, "/api/products?q=%25", { cookie })).json()) as ProductRow[];
    expect(wild).toEqual([]);
    expect((await call(ctx.env, "/api/products?category=abc&status=nonsense", { cookie })).status).toBe(200);
  });

  it("lists the categories for the form", async () => {
    const cats = (await (await call(ctx.env, "/api/products/categories", { cookie })).json()) as { id: number }[];
    expect(cats.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("what customers see", () => {
  it("shows a published product, its new price, and hides drafts", async () => {
    const p = await createOk({ name: "Store Visible Phone" }, { slug: "store-visible" });
    expect((await store("/products/store-visible")).status).toBe(200);
    await saveOk(p, { variants: [{ ...p.variants[0]!, pricePaise: 2599900 }] });
    expect(await (await store("/products/store-visible")).text()).toContain("25,999");
    await saveOk(await fetchOne(p.id), { status: "draft" });
    expect((await store("/products/store-visible")).status).toBe(404);
  });
});
