import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, BookingList } from "../shared/bookings";
import { brandSlug } from "../shared/catalogue";
import { parseCart, type CartPreview } from "../shared/cart";
import type { Order } from "../shared/orders";
import type { AdminProduct } from "../shared/products";
import { app } from "../worker/app";
import { MAX_BOOKINGS_PER_WINDOW } from "../worker/services/bookings";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
  await ctx.env.DB.prepare("UPDATE shop_settings SET shop_name = 'Test Shop', city = 'Thuraiyur', whatsapp_number = '919876543210' WHERE id = 1").run();
});
afterAll(async () => {
  await ctx.dispose();
});

let n = 0;
async function addProduct(opts: { brand: string; name?: string; categoryId?: number; stock?: number; pricePaise?: number; status?: string }) {
  const k = ++n;
  const price = opts.pricePaise ?? 1500000;
  const res = await call(ctx.env, "/api/products", {
    cookie,
    body: {
      uid: `mb-uid-${k}-xxxxxxxxxx`,
      slug: `mb-product-${k}`,
      name: opts.name ?? `Product ${k}`,
      categoryId: opts.categoryId ?? 1,
      brand: opts.brand,
      tagline: "",
      description: "",
      highlights: [],
      specs: [],
      status: opts.status ?? "published",
      colours: [{ id: null, name: "Black", swatch: "#111111" }],
      variants: [{ id: null, label: "Standard", mrpPaise: price + 100000, pricePaise: price, stock: opts.stock ?? 5 }],
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as AdminProduct;
}

const get = (path: string) => app.request(`${ORIGIN}${path}`, {}, ctx.env);
let ipN = 0;
const freshIp = () => `10.20.${Math.floor(++ipN / 250)}.${ipN % 250}`;
let u = 0;
const newUid = () => `mb-form-${++u}-xxxxxxxxxxxx`;
function post(path: string, fields: Record<string, string>, ip = freshIp(), origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  return app.request(`${ORIGIN}${path}`, { method: "POST", headers, body: new URLSearchParams(fields) }, ctx.env);
}
const count = async (sql: string, ...binds: unknown[]) => (await ctx.env.DB.prepare(sql).bind(...binds).first<{ n: number }>())!.n;

describe("brands", () => {
  let samsung: AdminProduct;
  let lg: AdminProduct;
  beforeAll(async () => {
    samsung = await addProduct({ brand: "Samsung", name: "Galaxy A56 5G" });
    await addProduct({ brand: "samsung ", name: "Galaxy Tab S10", categoryId: 2 });
    lg = await addProduct({ brand: "LG", name: "LG 1.5 Ton Split AC", categoryId: 7 });
    await addProduct({ brand: "Hidden Brand", name: "Unpublished thing", status: "draft" });
  });

  it("slugs brand names for URLs", () => {
    expect(brandSlug("LG Electronics")).toBe("lg-electronics");
    expect(brandSlug("  Blue Star ")).toBe("blue-star");
    expect(brandSlug("iQOO")).toBe("iqoo");
    expect(brandSlug("!!!")).toBe("");
  });

  it("gives each brand one page, whatever the spelling, with only published products", async () => {
    const res = await get("/brands/samsung");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    const html = await res.text();
    expect(html).toContain("<title>Samsung — prices and stock | Test Shop</title>");
    expect(html).toContain("Galaxy A56 5G");
    expect(html).toContain("Galaxy Tab S10");
    expect(html).not.toContain("LG 1.5 Ton Split AC");
    expect(html).toContain('<link rel="canonical" href="http://localhost/brands/samsung"');
    expect(html).toContain('href="/brands/lg"');
  });

  it("is a 404 for a brand with no published products, or a bad address", async () => {
    expect((await get("/brands/hidden-brand")).status).toBe(404);
    expect((await get("/brands/nobody")).status).toBe(404);
    expect((await get("/brands/Bad_Slug")).status).toBe(404);
  });

  it("lists brands beside the products and links the brand from the product page", async () => {
    const list = await (await get("/category/air-conditioners")).text();
    expect(list).toContain('href="/brands/lg"');
    expect(list).toContain("LG 1.5 Ton Split AC");
    const page = await (await get(`/products/${lg.slug}`)).text();
    expect(page).toContain('href="/brands/lg"');
    expect(page).toContain("data-add-to-cart");
    expect(page).toContain(`data-variant="${lg.variants[0]!.id}"`);
  });

  it("lists brands and the new pages in the sitemap", async () => {
    const xml = await (await get("/sitemap.xml")).text();
    for (const path of ["/brands/samsung", "/brands/lg", "/about", "/pre-book", "/privacy", "/terms", "/shipping", "/category/refrigerators"]) {
      expect(xml).toContain(`<loc>http://localhost${path}</loc>`);
    }
    expect(xml).not.toContain("hidden-brand");
    expect(xml).not.toContain("/search");
    const robots = await (await get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /cart");
    expect(robots).toContain("Disallow: /search");
  });

  it("finds products by brand from the search page, which stays out of Google", async () => {
    const res = await get("/search?q=samsung");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const html = await res.text();
    expect(html).toContain("Galaxy A56 5G");
    expect(html).not.toContain("LG 1.5 Ton Split AC");
    expect(samsung.brand).toBe("Samsung");
    const empty = await (await get("/search")).text();
    expect(empty).not.toContain('class="card"');
    expect(await (await get("/search?q=zzzz-nothing")).text()).toContain("Nothing matches");
  });
});

describe("fixed pages", () => {
  it("renders About, Privacy, Terms and Delivery, with no single-brand wording", async () => {
    for (const [path, title] of [
      ["/about", "About us"],
      ["/privacy", "Privacy"],
      ["/terms", "Terms"],
      ["/shipping", "Delivery &amp; pickup"],
    ] as const) {
      const res = await get(path);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(`<title>${title} — Test Shop</title>`);
      expect(html).not.toMatch(/xiaomi showroom/i);
      expect(html).toContain('href="/privacy"');
    }
  });

  it("uses a multi-brand title on the home page, and no banners", async () => {
    const html = await (await get("/")).text();
    expect(html).toContain("mobiles &amp; home appliances in Thuraiyur");
    expect(html).toContain('src="/static/photos/hero-store.jpg"');
    expect(html).toContain("/static/cart.js");
    expect(html).not.toMatch(/\sstyle=/);
  });
});

describe("cart", () => {
  it("reads only well-formed carts", () => {
    expect(parseCart('[{"v":1,"c":null,"q":2}]')).toEqual([{ v: 1, c: null, q: 2 }]);
    expect(parseCart("[]")).toBeNull();
    expect(parseCart('[{"v":1,"c":null,"q":11}]')).toBeNull();
    expect(parseCart('[{"v":"1","c":null,"q":1}]')).toBeNull();
    expect(parseCart("not json")).toBeNull();
    expect(parseCart(JSON.stringify(Array.from({ length: 21 }, (_, i) => ({ v: i + 1, c: null, q: 1 }))))).toBeNull();
    expect(parseCart("x".repeat(3000))).toBeNull();
  });

  it("prices the cart from the database, flags short stock and gone items, and is never cached", async () => {
    const a = await addProduct({ brand: "Vivo", stock: 3, pricePaise: 1000000 });
    const b = await addProduct({ brand: "Oppo", stock: 1, pricePaise: 2000000 });
    const res = await get(`/cart/data?l=${a.variants[0]!.id}.${a.colours[0]!.id}.2,${b.variants[0]!.id}.0.2,999999.0.1`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const data = (await res.json()) as CartPreview;
    expect(data.lines).toHaveLength(3);
    expect(data.lines[0]).toMatchObject({ ok: true, lineText: "₹20,000", colourName: "Black" });
    expect(data.lines[1]).toMatchObject({ ok: false, problem: "Only 1 left." });
    expect(data.lines[2]).toMatchObject({ ok: false, problem: "No longer available." });
    expect(data.totalText).toBe("₹20,000");
  });

  it("refuses a malformed cart query", async () => {
    expect((await get("/cart/data?l=1.2")).status).toBe(400);
    expect((await get("/cart/data?l=1.0.99")).status).toBe(400);
    expect(((await (await get("/cart/data")).json()) as CartPreview).lines).toEqual([]);
  });

  it("serves the cart page without caching or indexing", async () => {
    const res = await get("/cart");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const html = await res.text();
    expect(html).toContain('name="cart"');
    expect(html).toContain('action="/order"');
  });

  it("saves a cart as one order with several lines, priced by the server", async () => {
    const a = await addProduct({ brand: "Realme", stock: 5, pricePaise: 1200000 });
    const b = await addProduct({ brand: "Haier", stock: 2, pricePaise: 3000000, categoryId: 5 });
    const cart = JSON.stringify([
      { v: a.variants[0]!.id, c: a.colours[0]!.id, q: 2 },
      { v: b.variants[0]!.id, c: null, q: 1 },
    ]);
    const uid = newUid();
    const res = await post("/order", { uid, cart, name: "Meena", phone: "+91 98765 43210", note: "", website: "" });
    expect(res.status).toBe(303);
    const token = res.headers.get("location")!.split("/").pop()!;
    const id = await count("SELECT id AS n FROM orders WHERE token = ?1", token);
    const order = (await (await call(ctx.env, `/api/orders/${id}`, { cookie })).json()) as Order;
    expect(order.items).toHaveLength(2);
    expect(order.totalPaise).toBe(2 * 1200000 + 3000000);
    expect(order.customerPhone).toBe("9876543210");

    // The confirmation page tells cart.js which items to drop from the browser's cart.
    const done = await (await get(`/order/${token}`)).text();
    expect(done).toContain(`data-ordered="${a.variants[0]!.id},${b.variants[0]!.id}"`);

    // Sending the same form again returns the same order.
    const again = await post("/order", { uid, cart, name: "Meena", phone: "9876543210", note: "", website: "" });
    expect(again.headers.get("location")).toBe(res.headers.get("location"));
  });

  it("shows the cart again with the problem when stock is short or the cart is unreadable", async () => {
    const a = await addProduct({ brand: "Motorola", stock: 1 });
    const short = await post("/order", { uid: newUid(), cart: JSON.stringify([{ v: a.variants[0]!.id, c: null, q: 3 }]), name: "Arun", phone: "9876543210", note: "", website: "" });
    expect(short.status).toBe(400);
    const html = await short.text();
    expect(html).toContain("Only 1 left");
    expect(html).toContain('value="Arun"');
    expect(html).toContain("cart-line-bad");

    const broken = await post("/order", { uid: newUid(), cart: "nonsense", name: "Arun", phone: "9876543210", note: "", website: "" });
    expect(broken.status).toBe(400);
    expect(await broken.text()).toContain("Your cart is empty or could not be read");

    const badPhone = await post("/order", { uid: newUid(), cart: JSON.stringify([{ v: a.variants[0]!.id, c: null, q: 1 }]), name: "Arun", phone: "123", note: "", website: "" });
    expect(badPhone.status).toBe(400);
    expect(await badPhone.text()).toContain("10-digit mobile number");
  });

  it("refuses a cart order from another site", async () => {
    const a = await addProduct({ brand: "Nokia" });
    const res = await post("/order", { uid: newUid(), cart: JSON.stringify([{ v: a.variants[0]!.id, c: null, q: 1 }]), name: "X", phone: "9876543210", note: "", website: "" }, freshIp(), "https://evil.example");
    expect(res.status).toBe(403);
  });
});

describe("pre-booking", () => {
  const fields = (extra: Record<string, string> = {}) => ({ uid: newUid(), item: "Samsung Galaxy S26 Ultra, 512 GB", name: "Priya", phone: "098765 43210", note: "Titanium grey please", website: "", ...extra });

  it("shows the form with a fresh key each time", async () => {
    const a = await get("/pre-book");
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("no-store");
    const uid = (h: string) => h.match(/name="uid" value="([^"]+)"/)![1];
    const first = await a.text();
    expect(first).toContain('<link rel="canonical" href="http://localhost/pre-book"');
    expect(uid(first)).not.toBe(uid(await (await get("/pre-book")).text()));
    expect(await (await get("/pre-book?item=Nothing%20Phone%204")).text()).toContain('value="Nothing Phone 4"');
  });

  it("saves a booking once, with an audit row and no customer details in it", async () => {
    const f = fields();
    const res = await post("/pre-book", f);
    expect(res.status).toBe(303);
    const location = res.headers.get("location")!;
    expect(location).toMatch(/^\/pre-book\/[a-f0-9]{32}$/);
    const again = await post("/pre-book", f);
    expect(again.headers.get("location")).toBe(location);
    expect(await count("SELECT COUNT(*) AS n FROM bookings WHERE uid = ?1", f.uid)).toBe(1);
    const row = await ctx.env.DB.prepare("SELECT customer_phone, status FROM bookings WHERE uid = ?1").bind(f.uid).first<{ customer_phone: string; status: string }>();
    expect(row).toEqual({ customer_phone: "9876543210", status: "new" });
    const audits = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'booking.created' AND details LIKE ?1").bind(`%${f.uid}%`).all<{ details: string }>();
    expect(audits.results).toHaveLength(1);
    expect(audits.results[0]!.details).not.toContain("9876543210");

    const page = await get(location);
    expect(page.headers.get("x-robots-tag")).toBe("noindex");
    const html = await page.text();
    expect(html).toContain("Samsung Galaxy S26 Ultra, 512 GB");
    const link = html.match(/href="(https:\/\/wa\.me\/919876543210\?text=[^"]+)"/)![1]!;
    expect(decodeURIComponent(link.split("text=")[1]!)).toContain("pre-book");
  });

  it("shows field errors and keeps what was typed", async () => {
    const res = await post("/pre-book", fields({ item: "", phone: "12345" }));
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("Tell us what you want to pre-book");
    expect(html).toContain("10-digit mobile number");
    expect(html).toContain('value="Priya"');
    expect(html).toContain("noindex");
  });

  it("escapes what the customer typed", async () => {
    const res = await post("/pre-book", fields({ item: "<script>alert(1)</script>" }));
    const html = await (await get(res.headers.get("location")!)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("saves nothing for a bot that fills the honeypot, or a form from another site", async () => {
    const f = fields({ website: "http://spam" });
    expect((await post("/pre-book", f)).status).toBe(303);
    expect(await count("SELECT COUNT(*) AS n FROM bookings WHERE uid = ?1", f.uid)).toBe(0);
    expect((await post("/pre-book", fields(), freshIp(), null)).status).toBe(403);
  });

  it("limits how many bookings one visitor can send in an hour", async () => {
    const ip = freshIp();
    for (let i = 0; i < MAX_BOOKINGS_PER_WINDOW; i++) expect((await post("/pre-book", fields(), ip)).status).toBe(303);
    const res = await post("/pre-book", fields(), ip);
    expect(res.status).toBe(429);
    expect(await res.text()).toContain("several pre-bookings");
  });

  it("is a 404 for an unknown or malformed confirmation code", async () => {
    expect((await get("/pre-book/0123456789abcdef0123456789abcdef")).status).toBe(404);
    expect((await get("/pre-book/../../etc")).status).toBe(404);
  });
});

describe("admin pre-bookings", () => {
  async function newBooking(item = "OnePlus 14") {
    const f = { uid: newUid(), item, name: "Karthik", phone: "9876543210", note: "", website: "" };
    expect((await post("/pre-book", f)).status).toBe(303);
    return (await ctx.env.DB.prepare("SELECT id FROM bookings WHERE uid = ?1").bind(f.uid).first<{ id: number }>())!.id;
  }
  const move = (id: number, body: Record<string, unknown>) => call(ctx.env, `/api/bookings/${id}/status`, { method: "PUT", cookie, body });

  it("needs a signed-in owner", async () => {
    expect((await call(ctx.env, "/api/bookings")).status).toBe(401);
  });

  it("lists bookings with counts, and searches by product", async () => {
    await newBooking("Vivo X300 Pro");
    const all = (await (await call(ctx.env, "/api/bookings", { cookie })).json()) as BookingList;
    expect(all.bookings.length).toBeGreaterThan(0);
    expect(all.counts.new).toBeGreaterThan(0);
    const found = (await (await call(ctx.env, "/api/bookings?q=X300", { cookie })).json()) as BookingList;
    expect(found.bookings.map((b) => b.item)).toEqual(["Vivo X300 Pro"]);
    expect(found.bookings[0]!.number).toMatch(/^B-\d+$/);
  });

  it("moves new → contacted → completed, with audit rows, and refuses skips and stale forms", async () => {
    const id = await newBooking();
    const b0 = (await (await call(ctx.env, `/api/bookings/${id}`, { cookie })).json()) as Booking;
    const skip = await move(id, { status: "completed", reason: "", updatedAt: b0.updatedAt });
    expect(skip.status).toBe(409);
    expect(await errorCode(skip)).toBe("BAD_TRANSITION");
    const ok = await move(id, { status: "contacted", reason: "", updatedAt: b0.updatedAt });
    expect(ok.status).toBe(200);
    const b1 = (await ok.json()) as Booking;
    expect(b1.status).toBe("contacted");
    const stale = await move(id, { status: "completed", reason: "", updatedAt: b0.updatedAt });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
    expect((await move(id, { status: "completed", reason: "", updatedAt: b1.updatedAt })).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'booking.status_changed' AND details LIKE ?1", `%"bookingId":${id},%`)).toBe(2);
  });

  it("cancels only with a reason, and keeps the booking", async () => {
    const id = await newBooking();
    const b = (await (await call(ctx.env, `/api/bookings/${id}`, { cookie })).json()) as Booking;
    expect((await move(id, { status: "cancelled", reason: "", updatedAt: b.updatedAt })).status).toBe(400);
    const res = await move(id, { status: "cancelled", reason: "Customer bought elsewhere", updatedAt: b.updatedAt });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Booking).cancelReason).toBe("Customer bought elsewhere");
    expect(await count("SELECT COUNT(*) AS n FROM bookings WHERE id = ?1", id)).toBe(1);
  });

  it("refuses a status change from another site", async () => {
    const id = await newBooking();
    const res = await app.request(`${ORIGIN}/api/bookings/${id}/status`, { method: "PUT", headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" }, body: JSON.stringify({ status: "contacted", reason: "", updatedAt: 0 }) }, ctx.env);
    expect(res.status).toBe(403);
  });
});
