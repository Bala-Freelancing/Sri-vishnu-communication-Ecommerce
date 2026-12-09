import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminProduct } from "../shared/products";
import type { StockReport, StockRow } from "../shared/stock";
import { call, createTestContext, createUser, errorCode, login, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
async function addProduct(name: string, categoryId: number, variants: { label: string; price: number; stock: number }[], status = "published") {
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `stock-uid-${++n}-xxxxxxxx`,
      slug: `stock-product-${n}`,
      name,
      categoryId,
      brand: "Redmi",
      tagline: "",
      description: "",
      highlights: [],
      specs: [],
      status,
      colours: [],
      variants: variants.map((v) => ({ id: null, label: v.label, mrpPaise: v.price, pricePaise: v.price, stock: v.stock })),
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
}
const report = async (query = "") => (await (await call(ctx.env, `/api/stock${query}`, { cookie })).json()) as StockReport;
const put = (row: StockRow, stock: number, updatedAt = row.updatedAt) => call(ctx.env, `/api/stock/${row.variantId}`, { cookie, method: "PUT", body: { stock, updatedAt } });
const audits = async () => (await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'stock.updated'").first<{ n: number }>())!.n;
const find = (r: StockReport, label: string) => r.rows.find((x) => x.label === label)!;

describe("stock report", () => {
  it("needs a signed-in owner", async () => {
    expect((await call(ctx.env, "/api/stock")).status).toBe(401);
    expect((await call(ctx.env, "/api/stock/1", { method: "PUT", body: { stock: 1, updatedAt: 1 } })).status).toBe(401);
  });

  it("lists active versions, lowest stock first, with shop-wide totals", async () => {
    await addProduct("Report Phone", 1, [
      { label: "R-Out", price: 1000000, stock: 0 },
      { label: "R-Low", price: 2000000, stock: 3 },
      { label: "R-Plenty", price: 3000000, stock: 50 },
    ]);
    const r = await report();
    const mine = r.rows.filter((x) => x.label.startsWith("R-")).map((x) => x.label);
    expect(mine).toEqual(["R-Out", "R-Low", "R-Plenty"]);
    expect(r.summary.versions).toBe(3);
    expect(r.summary.outOfStock).toBe(1);
    expect(r.summary.lowStock).toBe(1);
    expect(r.summary.valuePaise).toBe(2000000 * 3 + 3000000 * 50);
    expect(find(r, "R-Out")).toMatchObject({ productName: "Report Phone", categoryName: "Mobiles", pricePaise: 1000000, stock: 0 });
  });

  it("filters by level, category and search text, treating % as plain text", async () => {
    await addProduct("Filter Tablet", 2, [{ label: "F-Pad", price: 1500000, stock: 0 }]);
    expect((await report("?level=out")).rows.every((x) => x.stock === 0)).toBe(true);
    expect((await report("?level=low")).rows.every((x) => x.stock >= 1 && x.stock <= 5)).toBe(true);
    expect((await report("?level=in")).rows.every((x) => x.stock > 5)).toBe(true);
    expect((await report("?category=2")).rows.every((x) => x.categoryName === "Tablets")).toBe(true);
    expect((await report("?q=filter%20tab")).rows.map((x) => x.label)).toEqual(["F-Pad"]);
    expect((await report("?q=F-Pa")).rows.map((x) => x.label)).toEqual(["F-Pad"]);
    expect((await report("?q=%25")).rows).toEqual([]);
    expect((await call(ctx.env, "/api/stock?category=abc&level=zzz", { cookie })).status).toBe(200);
  });

  it("leaves out versions that were removed from a product", async () => {
    const p = await addProduct("Removed Version Phone", 1, [{ label: "X-Keep", price: 100000, stock: 1 }, { label: "X-Drop", price: 100000, stock: 1 }]);
    const res = await call(ctx.env, `/api/products/${p.id}`, {
      cookie,
      method: "PUT",
      body: { name: p.name, categoryId: 1, brand: "Redmi", tagline: "", description: "", highlights: [], specs: [], status: "published", colours: [], variants: [p.variants[0]], updatedAt: p.updatedAt },
    });
    expect(res.status).toBe(200);
    expect((await report("?q=X-")).rows.map((x) => x.label)).toEqual(["X-Keep"]);
  });
});

describe("changing stock", () => {
  it("saves the new quantity with an audit row, and shows it in the product and the store", async () => {
    const p = await addProduct("Edit Stock Phone", 1, [{ label: "E-One", price: 1200000, stock: 2 }]);
    const row = find(await report("?q=E-One"), "E-One");
    const before = await audits();
    const res = await put(row, 9);
    expect(res.status).toBe(200);
    expect(((await res.json()) as StockRow).stock).toBe(9);
    expect(await audits()).toBe(before + 1);
    const detail = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'stock.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(detail!.details)).toMatchObject({ version: "E-One", before: 2, after: 9 });
    const product = (await (await call(ctx.env, `/api/products/${p.id}`, { cookie })).json()) as AdminProduct;
    expect(product.variants[0]!.stock).toBe(9);
  });

  it("does not write when the quantity is unchanged", async () => {
    await addProduct("Same Stock Phone", 1, [{ label: "S-One", price: 1200000, stock: 4 }]);
    const row = find(await report("?q=S-One"), "S-One");
    const before = await audits();
    expect((await put(row, 4)).status).toBe(200);
    expect(await audits()).toBe(before);
  });

  it("refuses a stale copy, changes nothing and writes no audit row", async () => {
    await addProduct("Stale Stock Phone", 1, [{ label: "T-One", price: 1200000, stock: 4 }]);
    const row = find(await report("?q=T-One"), "T-One");
    expect((await put(row, 6)).status).toBe(200);
    const before = await audits();
    const stale = await put(row, 7);
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
    expect(find(await report("?q=T-One"), "T-One").stock).toBe(6);
    expect(await audits()).toBe(before);
  });

  it("makes an open product form out of date, so it cannot put the old quantity back", async () => {
    const p = await addProduct("Race Phone", 1, [{ label: "Z-One", price: 1200000, stock: 4 }]);
    const row = find(await report("?q=Z-One"), "Z-One");
    expect((await put(row, 1)).status).toBe(200);
    const res = await call(ctx.env, `/api/products/${p.id}`, {
      cookie,
      method: "PUT",
      body: { name: p.name, categoryId: 1, brand: "Redmi", tagline: "", description: "", highlights: [], specs: [], status: "published", colours: [], variants: p.variants, updatedAt: p.updatedAt },
    });
    expect(res.status).toBe(409);
    expect(find(await report("?q=Z-One"), "Z-One").stock).toBe(1);
  });

  it.each([[-1], [1.5], [100001]])("rejects a quantity of %s", async (qty) => {
    await addProduct("Bad Qty Phone", 1, [{ label: `B-${qty}`, price: 1200000, stock: 4 }]);
    const row = find(await report(`?q=B-${qty}`), `B-${qty}`);
    expect((await put(row, qty)).status).toBe(400);
  });

  it("answers 404 for a version that does not exist", async () => {
    expect((await call(ctx.env, "/api/stock/999999", { cookie, method: "PUT", body: { stock: 1, updatedAt: 1 } })).status).toBe(404);
    expect((await call(ctx.env, "/api/stock/abc", { cookie, method: "PUT", body: { stock: 1, updatedAt: 1 } })).status).toBe(404);
  });
});
