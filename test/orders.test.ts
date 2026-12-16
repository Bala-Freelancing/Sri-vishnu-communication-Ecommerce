import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminProduct } from "../shared/products";
import type { Order, OrderList } from "../shared/orders";
import { app } from "../worker/app";
import { MAX_ORDERS_PER_WINDOW } from "../worker/services/orders";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
  await ctx.env.DB.prepare("UPDATE shop_settings SET shop_name = 'Test Shop', whatsapp_number = '919876543210' WHERE id = 1").run();
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
async function addProduct(stock: number, status = "published", pricePaise = 1999900) {
  const k = ++n;
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `order-uid-${k}-xxxxxxxx`,
      slug: `order-product-${k}`,
      name: `Order Phone ${k}`,
      categoryId: 1,
      brand: "Redmi",
      tagline: "",
      description: "",
      highlights: [],
      specs: [],
      status,
      colours: [{ id: null, name: "Black", swatch: "#111111" }],
      variants: [{ id: null, label: "8 GB + 128 GB", mrpPaise: pricePaise + 100000, pricePaise, stock }],
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
}

let u = 0;
let ipN = 0;
const freshIp = () => `172.16.${Math.floor(++ipN / 250)}.${ipN % 250}`;

/** Submits the public order form the way a browser does. */
function submit(fields: Record<string, string>, ip = freshIp()) {
  const body = new URLSearchParams({ uid: `form-uid-${++u}-xxxxxxxxxx`, qty: "1", name: "Ravi Kumar", phone: "98765 43210", note: "", website: "", ...fields });
  return app.request(`${ORIGIN}/order`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip }, body }, ctx.env);
}
const lineFields = (p: AdminProduct) => ({ variant: String(p.variants[0]!.id), colour: String(p.colours[0]!.id) });
const orders = async (query = "") => (await (await call(ctx.env, `/api/orders${query}`, { cookie })).json()) as OrderList;
const tokenOf = (res: Response) => res.headers.get("location")!.split("/").pop()!;
const count = async (sql: string) => (await ctx.env.DB.prepare(sql).first<{ n: number }>())!.n;

describe("order form", () => {
  it("shows the chosen item and a fresh idempotency key each time, never cached", async () => {
    const p = await addProduct(5);
    const a = await app.request(`${ORIGIN}/order?variant=${p.variants[0]!.id}&colour=${p.colours[0]!.id}`, {}, ctx.env);
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(a.headers.get("x-robots-tag")).toBe("noindex");
    const html = await a.text();
    expect(html).toContain(p.name);
    expect(html).toContain("₹19,999");
    expect(html).toContain("8 GB + 128 GB");
    const uid = (h: string) => h.match(/name="uid" value="([^"]+)"/)![1];
    const b = await (await app.request(`${ORIGIN}/order?variant=${p.variants[0]!.id}`, {}, ctx.env)).text();
    expect(uid(html)).not.toBe(uid(b));
  });

  it("is a 404 for a draft, a missing or a made-up item", async () => {
    const draft = await addProduct(5, "draft");
    expect((await app.request(`${ORIGIN}/order?variant=${draft.variants[0]!.id}`, {}, ctx.env)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/order?variant=999999`, {}, ctx.env)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/order?variant=abc`, {}, ctx.env)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/order`, {}, ctx.env)).status).toBe(404);
  });

  it("says so, with no form, when the item is out of stock", async () => {
    const p = await addProduct(0);
    const html = await (await app.request(`${ORIGIN}/order?variant=${p.variants[0]!.id}`, {}, ctx.env)).text();
    expect(html).toContain("out of stock");
    expect(html).not.toContain('action="/order"');
  });

  it("is linked from the product page, but not when the item is out of stock", async () => {
    const p = await addProduct(5);
    const page = await (await app.request(`${ORIGIN}/products/${p.slug}`, {}, ctx.env)).text();
    expect(page).toContain(`/order?variant=${p.variants[0]!.id}&amp;colour=${p.colours[0]!.id}`);
    const out = await addProduct(0);
    expect(await (await app.request(`${ORIGIN}/products/${out.slug}`, {}, ctx.env)).text()).not.toContain("/order?variant=");
  });
});

describe("placing an order", () => {
  it("saves it with server prices, a tidy phone number and an audit row without personal details, then shows the confirmation", async () => {
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), qty: "2", note: "Please pack a gift box" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/^\/order\/[0-9a-f]{32}$/);

    const list = await orders();
    const o = list.orders.find((x) => x.firstItem.startsWith(p.name))!;
    expect(o.customerPhone).toBe("9876543210");
    expect(o.totalPaise).toBe(2 * 1999900);
    expect(o.status).toBe("new");
    expect(o.number).toBe(1000 + o.id);
    const full = (await (await call(ctx.env, `/api/orders/${o.id}`, { cookie })).json()) as Order;
    expect(full.items).toEqual([expect.objectContaining({ qty: 2, unitPricePaise: 1999900, colourName: "Black", productName: p.name })]);
    expect(full.note).toBe("Please pack a gift box");

    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'order.created' ORDER BY id DESC").first<{ details: string }>();
    expect(audit!.details).not.toContain("9876543210");
    expect(audit!.details).not.toContain("Ravi");

    const done = await app.request(`${ORIGIN}${res.headers.get("location")}`, {}, ctx.env);
    expect(done.status).toBe(200);
    expect(done.headers.get("cache-control")).toBe("no-store");
    const html = await done.text();
    expect(html).toContain(`Order request #${o.number} saved`);
    expect(html).toContain("https://wa.me/919876543210?text=");
    expect(decodeURIComponent(html.match(/wa\.me\/919876543210\?text=([^"]+)"/)![1]!.replace(/&amp;/g, "&"))).toContain(`Order #${o.number}`);
  });

  it("keeps the customer's pickup or delivery choice, tells the shop, and treats anything else as pickup", async () => {
    const p = await addProduct(5);
    const form = await (await app.request(`${ORIGIN}/order?variant=${p.variants[0]!.id}`, {}, ctx.env)).text();
    expect(form).toContain('<input type="radio" name="fulfilment" value="pickup" checked=""/>');
    expect(form).toContain("This is an order request.");
    expect(form).toContain("No payment is taken on this website.");
    expect(form).toContain('class="privacy-note"');

    const res = await submit({ ...lineFields(p), fulfilment: "delivery" }, freshIp());
    expect(res.status).toBe(303);
    const done = await (await app.request(`${ORIGIN}${res.headers.get("location")}`, {}, ctx.env)).text();
    expect(decodeURIComponent(done.match(/wa\.me\/919876543210\?text=([^"]+)"/)![1]!.replace(/&amp;/g, "&").replace(/&#39;/g, "'"))).toContain("I'd like it delivered");
    const list = await orders();
    const o = list.orders[0]!;
    expect(o.fulfilment).toBe("delivery");
    expect(done).toContain("You asked for delivery");
    const full = (await (await call(ctx.env, `/api/orders/${o.id}`, { cookie })).json()) as Order;
    expect(full.fulfilment).toBe("delivery");

    const odd = await submit({ ...lineFields(p), fulfilment: "drone" }, freshIp());
    expect(odd.status).toBe(303);
    const latest = await ctx.env.DB.prepare("SELECT fulfilment FROM orders ORDER BY id DESC LIMIT 1").first<{ fulfilment: string }>();
    expect(latest!.fulfilment).toBe("pickup");
  });

  it("keeps the delivery choice when the form comes back with a mistake", async () => {
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), fulfilment: "delivery", name: "" }, freshIp());
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('<input type="radio" name="fulfilment" value="delivery" checked=""/>');
    expect(html).not.toContain('value="pickup" checked=""');
  });

  it("helps the customer when WhatsApp does not open: order number, a call link and the message to copy", async () => {
    await ctx.env.DB.prepare("UPDATE shop_settings SET phone = '9629843545' WHERE id = 1").run();
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), fulfilment: "pickup" }, freshIp());
    const done = await (await app.request(`${ORIGIN}${res.headers.get("location")}`, {}, ctx.env)).text();
    const number = done.match(/Order request #(\d+) saved/)![1];
    expect(done).toContain('<details class="order-recover">');
    expect(done).toContain(`quote order #${number}`);
    expect(done).toMatch(/<a href="tel:\+?9?1?9629843545">/);
    expect(done).toContain('<pre class="order-message">');
    expect(done).toContain(`Order #${number}`);
    expect(done).toContain("You will pick it up from the showroom.");
    // The page is a stable address the customer can come back to.
    const again = await app.request(`${ORIGIN}${res.headers.get("location")}`, {}, ctx.env);
    expect(again.status).toBe(200);
    await ctx.env.DB.prepare("UPDATE shop_settings SET phone = '' WHERE id = 1").run();
  });

  it("returns the first order when the same form is sent twice", async () => {
    const p = await addProduct(5);
    const fields = { ...lineFields(p), uid: "same-uid-twice-xxxxxx" };
    const ip = freshIp();
    const a = await submit(fields, ip);
    const b = await submit(fields, ip);
    expect(tokenOf(b)).toBe(tokenOf(a));
    expect(await count(`SELECT COUNT(*) AS n FROM orders WHERE uid = 'same-uid-twice-xxxxxx'`)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM order_items WHERE order_id = (SELECT id FROM orders WHERE uid = 'same-uid-twice-xxxxxx')`)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order.created' AND details LIKE '%same-uid-twice-xxxxxx%'`)).toBe(1);
  });

  it("makes one order when a cart is sent twice at the same moment (a double tap)", async () => {
    const p = await addProduct(5);
    const q = await addProduct(5);
    const cart = JSON.stringify([
      { v: p.variants[0]!.id, c: p.colours[0]!.id, q: 2 },
      { v: q.variants[0]!.id, c: q.colours[0]!.id, q: 1 },
    ]);
    const fields = { cart, uid: "double-tap-cart-xxxxxx", fulfilment: "delivery" };
    const ip = freshIp();
    const [a, b] = await Promise.all([submit(fields, ip), submit(fields, ip)]);
    expect(a.status).toBe(303);
    expect(b.status).toBe(303);
    expect(tokenOf(b)).toBe(tokenOf(a));
    expect(await count(`SELECT COUNT(*) AS n FROM orders WHERE uid = 'double-tap-cart-xxxxxx'`)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM order_items WHERE order_id = (SELECT id FROM orders WHERE uid = 'double-tap-cart-xxxxxx')`)).toBe(2);
    const order = await ctx.env.DB.prepare("SELECT fulfilment, total_paise FROM orders WHERE uid = 'double-tap-cart-xxxxxx'").first<{ fulfilment: string; total_paise: number }>();
    expect(order!.fulfilment).toBe("delivery");
  });

  it("uses today's price, not one the browser sends, and keeps the old price on an old order", async () => {
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), price: "1", total: "1", unitPricePaise: "1" });
    const o = (await orders()).orders.find((x) => x.firstItem.startsWith(p.name))!;
    expect(o.totalPaise).toBe(1999900);
    await ctx.env.DB.prepare("UPDATE product_variants SET price_paise = 100 WHERE id = ?1").bind(p.variants[0]!.id).run();
    const full = (await (await call(ctx.env, `/api/orders/${o.id}`, { cookie })).json()) as Order;
    expect(full.totalPaise).toBe(1999900);
    expect(full.items[0]!.unitPricePaise).toBe(1999900);
    expect(res.status).toBe(303);
  });

  it("refuses more than is in stock, an out-of-stock item and a colour from another product", async () => {
    const p = await addProduct(2);
    const over = await submit({ ...lineFields(p), qty: "3" });
    expect(over.status).toBe(400);
    expect(await over.text()).toContain("Only 2 left");
    const out = await addProduct(0);
    const gone = await submit(lineFields(out));
    expect(gone.status).toBe(400);
    expect(await gone.text()).toContain("out of stock");
    const other = await addProduct(5);
    const wrong = await submit({ variant: String(p.variants[0]!.id), colour: String(other.colours[0]!.id) });
    expect(wrong.status).toBe(400);
    const draft = await addProduct(5, "draft");
    expect((await submit(lineFields(draft))).status).toBe(404);
    expect(await count(`SELECT COUNT(*) AS n FROM orders WHERE total_paise = 0`)).toBe(0);
  });

  it("rejects a bad name or phone, keeps what was typed, and saves nothing", async () => {
    const p = await addProduct(5);
    const before = await count("SELECT COUNT(*) AS n FROM orders");
    const res = await submit({ ...lineFields(p), name: "  ", phone: "12345" });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("Enter your name");
    expect(html).toContain("10-digit mobile number");
    expect(html).toContain('value="12345"');
    expect(await count("SELECT COUNT(*) AS n FROM orders")).toBe(before);
    expect((await submit({ ...lineFields(p), qty: "11" })).status).toBe(400);
    expect((await submit({ ...lineFields(p), qty: "0" })).status).toBe(400);
  });

  it("escapes what the customer typed", async () => {
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), name: '<script>alert(1)</script>', note: "<img src=x onerror=alert(1)>" });
    expect(res.status).toBe(303);
    const html = await (await app.request(`${ORIGIN}${res.headers.get("location")}`, {}, ctx.env)).text();
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("&lt;script&gt;");
  });

  it("silently drops a form with the hidden field filled in", async () => {
    const p = await addProduct(5);
    const before = await count("SELECT COUNT(*) AS n FROM orders");
    const res = await submit({ ...lineFields(p), website: "http://spam.example" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    expect(await count("SELECT COUNT(*) AS n FROM orders")).toBe(before);
  });

  it("limits how many orders one visitor can place in an hour, but not other visitors", async () => {
    const p = await addProduct(500);
    const ip = freshIp();
    for (let i = 0; i < MAX_ORDERS_PER_WINDOW; i++) expect((await submit(lineFields(p), ip)).status).toBe(303);
    const blocked = await submit(lineFields(p), ip);
    expect(blocked.status).toBe(429);
    expect(await blocked.text()).toContain("call or message the shop");
    expect((await submit(lineFields(p), freshIp())).status).toBe(303);
  });

  it("blocks a form from another site and an oversized body", async () => {
    const p = await addProduct(5);
    const body = new URLSearchParams({ uid: "cross-site-uid-xxxx", ...lineFields(p), qty: "1", name: "A", phone: "9876543210", note: "" });
    const cross = await app.request(`${ORIGIN}/order`, { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/x-www-form-urlencoded" }, body }, ctx.env);
    expect(cross.status).toBe(403);
    const big = await submit({ ...lineFields(p), note: "x".repeat(9000) });
    expect(big.status).toBe(413);
  });

  it("keeps the confirmation page private: unknown or malformed codes are 404", async () => {
    expect((await app.request(`${ORIGIN}/order/${"a".repeat(32)}`, {}, ctx.env)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/order/1`, {}, ctx.env)).status).toBe(404);
    const robots = await (await app.request(`${ORIGIN}/robots.txt`, {}, ctx.env)).text();
    expect(robots).toContain("Disallow: /order");
  });
});

describe("orders in the admin", () => {
  it("needs a signed-in owner", async () => {
    expect((await call(ctx.env, "/api/orders")).status).toBe(401);
    expect((await call(ctx.env, "/api/orders/1")).status).toBe(401);
    expect((await call(ctx.env, "/api/orders/1/status", { method: "PUT", body: { status: "confirmed", reason: "", updatedAt: 1 } })).status).toBe(401);
  });

  async function placeOne(name: string, phone = "9876500000") {
    const p = await addProduct(5);
    const res = await submit({ ...lineFields(p), name, phone });
    expect(res.status).toBe(303);
    const o = (await orders(`?q=${encodeURIComponent(name)}`)).orders[0]!;
    return (await (await call(ctx.env, `/api/orders/${o.id}`, { cookie })).json()) as Order;
  }
  const move = (o: Order, status: string, reason = "", updatedAt = o.updatedAt) => call(ctx.env, `/api/orders/${o.id}/status`, { cookie, method: "PUT", body: { status, reason, updatedAt } });

  it("lists newest first, filters by status, searches by name, phone and number, and counts by status", async () => {
    const a = await placeOne("Zed Filterone", "9000011111");
    const b = await placeOne("Zed Filtertwo", "9000022222");
    await move(b, "confirmed");
    expect((await orders("?status=confirmed")).orders.map((x) => x.id)).toContain(b.id);
    expect((await orders("?status=confirmed")).orders.map((x) => x.id)).not.toContain(a.id);
    expect((await orders("?q=Filterone")).orders.map((x) => x.id)).toEqual([a.id]);
    expect((await orders("?q=9000022222")).orders.map((x) => x.id)).toEqual([b.id]);
    expect((await orders(`?q=${b.number}`)).orders.map((x) => x.id)).toEqual([b.id]);
    const all = await orders();
    expect(all.orders[0]!.createdAt).toBeGreaterThanOrEqual(all.orders[1]!.createdAt);
    expect(all.counts.new).toBeGreaterThan(0);
    expect(all.counts.confirmed).toBeGreaterThan(0);
    expect((await orders("?q=100%25")).orders).toHaveLength(0);
  });

  it("moves an order forward step by step, writing an audit row each time", async () => {
    let o = await placeOne("Step Walker");
    for (const status of ["confirmed", "ready", "completed"] as const) {
      const res = await move(o, status);
      expect(res.status).toBe(200);
      o = (await res.json()) as Order;
      expect(o.status).toBe(status);
    }
    const rows = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'order.status_changed' AND details LIKE ?1 ORDER BY id").bind(`%"orderId":${o.id},%`).all<{ details: string }>();
    expect(rows.results.map((r) => JSON.parse(r.details).to)).toEqual(["confirmed", "ready", "completed"]);
  });

  it("refuses skipping a step or changing a finished order", async () => {
    const o = await placeOne("Skipper");
    const skip = await move(o, "completed");
    expect(skip.status).toBe(409);
    expect(await errorCode(skip)).toBe("BAD_TRANSITION");
    const done = (await (await move((await (await move(o, "confirmed")).json()) as Order, "cancelled", "Customer changed mind")).json()) as Order;
    expect(done.status).toBe("cancelled");
    expect(done.cancelReason).toBe("Customer changed mind");
    expect(await errorCode(await move(done, "confirmed"))).toBe("BAD_TRANSITION");
  });

  it("needs a reason to cancel and keeps the cancelled order", async () => {
    const o = await placeOne("Canceller");
    const noReason = await move(o, "cancelled", "  ");
    expect(noReason.status).toBe(400);
    expect((await call(ctx.env, `/api/orders/${o.id}`, { cookie })).status).toBe(200);
    expect(((await (await move(o, "cancelled", "Out of budget")).json()) as Order).status).toBe("cancelled");
    expect(await count(`SELECT COUNT(*) AS n FROM orders WHERE id = ${o.id}`)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM order_items WHERE order_id = ${o.id}`)).toBe(1);
  });

  it("detects a second tab: a stale change is a conflict and leaves no audit row", async () => {
    const o = await placeOne("Two Tabs");
    expect((await move(o, "confirmed")).status).toBe(200);
    const before = await count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order.status_changed'");
    const stale = await move(o, "confirmed");
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
    expect(await count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order.status_changed'")).toBe(before);
  });

  it("is a 404 for an unknown order", async () => {
    expect((await call(ctx.env, "/api/orders/999999", { cookie })).status).toBe(404);
    expect((await call(ctx.env, "/api/orders/abc", { cookie })).status).toBe(404);
    expect((await move({ id: 999999, updatedAt: 1 } as Order, "confirmed")).status).toBe(404);
  });
});
