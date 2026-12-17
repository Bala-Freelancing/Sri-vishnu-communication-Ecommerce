import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { liveOffersOf, type DailyOffer } from "../shared/offers";
import { app } from "../worker/app";
import { liveOffers } from "../worker/services/offers";
import { call, createTestContext, createUser, errorCode, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
  await ctx.env.DB.prepare("UPDATE shop_settings SET whatsapp_number = '919943697694' WHERE id = 1").run();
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

let u = 0;
const offer = (extra: Record<string, unknown> = {}) => ({
  uid: `offer-uid-${++u}-xxxxxxxx`,
  headline: "Flat ₹2,000 off on Galaxy S25",
  subtext: "",
  code: "",
  imageKey: "",
  imageAlt: "",
  buttonKind: "none",
  buttonLabel: "",
  link: "",
  isActive: true,
  showFrom: null,
  showUntil: null,
  ...extra,
});
async function createOk(body: Record<string, unknown>): Promise<DailyOffer> {
  const res = await call(ctx.env, "/api/offers", { cookie, body });
  expect(res.status).toBe(201);
  return (await res.json()) as DailyOffer;
}
const fields = (o: DailyOffer) => {
  const { id: _i, uid: _u, ...rest } = o;
  return rest;
};
const page = async (path = "/") => (await app.request(`${ORIGIN}${path}`, {}, ctx.env)).text();
const popup = (html: string) => html.match(/<dialog class="offer[^"]*"[\s\S]*?<\/dialog>/)?.[0] ?? null;
const clear = () => ctx.env.DB.prepare("DELETE FROM daily_offers").run();

describe("daily offer pop-up", () => {
  it("is absent while there is no offer, then rides on every ordinary page", async () => {
    expect(popup(await page())).toBeNull();
    expect(await page()).not.toContain("/static/offer.js");

    const key = await upload(1);
    const until = Date.now() + 5 * HOUR;
    const o = await createOk(offer({ subtext: "On exchange, at the showroom", code: " pongal-500 ", imageKey: key, imageAlt: "Galaxy S25 offer", buttonKind: "whatsapp", showUntil: until }));
    expect(o.code).toBe("PONGAL-500");

    for (const path of ["/", "/products", "/about", "/contact"]) {
      const dialog = popup(await page(path));
      expect(dialog, path).not.toBeNull();
    }
    const html = await page("/products");
    const dialog = popup(html)!;
    expect(dialog).toContain(`data-offer="${o.id}-${o.updatedAt}"`);
    expect(dialog).toContain("Flat ₹2,000 off on Galaxy S25");
    expect(dialog).toContain("On exchange, at the showroom");
    expect(dialog).toContain("PONGAL-500");
    expect(dialog).toContain(`src="/media/${key}"`);
    expect(dialog).toContain('loading="lazy"');
    expect(dialog).toContain("Offer ends");
    // WhatsApp button names the offer and its code.
    expect(dialog).toContain("https://wa.me/919943697694?text=");
    expect(dialog).toContain(encodeURIComponent("(code PONGAL-500)"));
    expect(dialog).toContain("Ask on WhatsApp");
    // A real close button, no inline script or style.
    expect(dialog).toContain('<form method="dialog">');
    expect(dialog).not.toMatch(/\sstyle=|onclick/);
    expect(html).toContain("/static/offer.js?v=");

    // Not on error pages.
    expect(popup(await page("/products/no-such-thing"))).toBeNull();
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'offer.created'").all<{ details: string }>();
    expect(audit.results).toHaveLength(1);
    expect(audit.results[0]!.details).toContain("PONGAL-500");
  });

  it("shows the live offers, inside their dates and switched on, latest start first", async () => {
    await clear();
    const now = Date.now();
    await createOk(offer({ headline: "Standing offer" }));
    await createOk(offer({ headline: "Yesterday's", showFrom: now - 30 * HOUR, showUntil: now - 6 * HOUR }));
    const today = await createOk(offer({ headline: "Today's", showFrom: now - 2 * HOUR, showUntil: now + 10 * HOUR }));
    await createOk(offer({ headline: "Tomorrow's", showFrom: now + 20 * HOUR }));
    await createOk(offer({ headline: "Switched off", showFrom: now - HOUR, isActive: false }));

    expect((await liveOffers(ctx.env.DB, now)).map((o) => o.headline)).toEqual(["Today's", "Standing offer"]);
    expect(popup(await page())).toContain('id="offer-title">Today&#39;s</h2>');
    expect(popup(await page())).toContain('id="offer-title-2">Standing offer</h2>');
    // The admin list names the same offer as the store.
    const list = (await (await call(ctx.env, "/api/offers", { cookie })).json()) as DailyOffer[];
    expect(liveOffersOf(list, now)[0]!.id).toBe(today.id);
    // Tomorrow, tomorrow's offer takes over; with today's off, the standing one shows.
    expect((await liveOffers(ctx.env.DB, now + 21 * HOUR))[0]!.headline).toBe("Tomorrow's");
    const off = await call(ctx.env, `/api/offers/${today.id}`, { method: "PUT", cookie, body: { ...fields(today), isActive: false } });
    expect(off.status).toBe(200);
    expect((await liveOffers(ctx.env.DB, now)).map((o) => o.headline)).toEqual(["Standing offer"]);
    expect(liveOffersOf(list.map((o) => (o.id === today.id ? { ...o, isActive: false } : o)), now).map((o) => o.headline)).toEqual(["Standing offer"]);
  });

  it("shows up to three live offers as slides, in the owner's order", async () => {
    await clear();
    const now = Date.now();
    const a = await createOk(offer({ headline: "Offer A", showFrom: now - 5 * HOUR }));
    const b = await createOk(offer({ headline: "Offer B", sortOrder: 2, showFrom: now - HOUR }));
    const c = await createOk(offer({ headline: "Offer C", sortOrder: 3 }));
    await createOk(offer({ headline: "Offer D", sortOrder: 4 }));
    expect(a.sortOrder).toBe(1);

    const live = await liveOffers(ctx.env.DB, now);
    expect(live.map((o) => o.headline)).toEqual(["Offer A", "Offer B", "Offer C"]);
    const list = (await (await call(ctx.env, "/api/offers", { cookie })).json()) as DailyOffer[];
    expect(liveOffersOf(list, now).map((o) => o.id)).toEqual(live.map((o) => o.id));

    const dialog = popup(await page())!;
    expect(dialog).toContain('class="offer offer-many"');
    expect(dialog).toContain('aria-label="Today&#39;s offers"');
    expect(dialog.match(/data-offer-slide/g)).toHaveLength(3);
    expect(dialog.match(/data-offer-dot=/g)).toHaveLength(3);
    expect(dialog).not.toContain("Offer D");
    // A new set of versions shows the pop-up again in the same visit.
    expect(dialog).toContain(`data-offer="${a.id}-${a.updatedAt}.${b.id}-${b.updatedAt}.${c.id}-${c.updatedAt}"`);
    // Ids stay unique across the slides.
    const ids = [...dialog.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);

    // Moving B to position 1: audited, and the store follows. On a tie the later start comes first.
    const moved = await call(ctx.env, `/api/offers/${b.id}`, { method: "PUT", cookie, body: { ...fields(b), sortOrder: 1 } });
    expect(moved.status).toBe(200);
    expect((await liveOffers(ctx.env.DB, now)).map((o) => o.headline)).toEqual(["Offer B", "Offer A", "Offer C"]);
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'offer.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect(audit!.details).toContain("sortOrder");

    // An admin tab from before this release sends no position: the offer keeps its place.
    const { sortOrder: _s, ...old } = fields((await (await call(ctx.env, `/api/offers/${b.id}`, { cookie })).json()) as DailyOffer);
    const saved = await call(ctx.env, `/api/offers/${b.id}`, { method: "PUT", cookie, body: { ...old, headline: "Offer B2" } });
    expect(((await saved.json()) as DailyOffer).sortOrder).toBe(1);
    const bad = await call(ctx.env, "/api/offers", { cookie, body: offer({ sortOrder: 10 }) });
    expect(bad.status).toBe(400);

    // One offer: a plain card, no dots.
    await clear();
    await createOk(offer({ headline: "Only one" }));
    const single = popup(await page())!;
    expect(single).toContain('aria-labelledby="offer-title"');
    expect(single).not.toContain("data-offer-dot");
    expect(single).not.toContain("offer-many");
  });

  it("opens a page on the shop, and refuses links elsewhere and bad input", async () => {
    await clear();
    const o = await createOk(offer({ buttonKind: "page", link: "/category/mobiles", buttonLabel: "Shop phones" }));
    const dialog = popup(await page())!;
    expect(dialog).toContain('href="/category/mobiles"');
    expect(dialog).toContain("Shop phones");
    expect(dialog).not.toContain("wa.me");
    // A link with no page button is dropped, so the button and the link always agree.
    const dropped = await createOk(offer({ buttonKind: "whatsapp", link: "/products" }));
    expect(dropped.link).toBe("");

    const refused = async (body: Record<string, unknown>, field: string) => {
      const res = await call(ctx.env, "/api/offers", { cookie, body });
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: { fields: Record<string, string[]> } };
      expect(Object.keys(json.error.fields)).toContain(field);
    };
    await refused(offer({ headline: "  " }), "headline");
    await refused(offer({ buttonKind: "page" }), "link");
    await refused(offer({ buttonKind: "page", link: "https://evil.example/" }), "link");
    await refused(offer({ buttonKind: "page", link: "//evil.example" }), "link");
    await refused(offer({ code: "50% OFF!" }), "code");
    await refused(offer({ imageKey: `${"b".repeat(32)}.jpg` }), "imageKey");
    await refused(offer({ showFrom: Date.now(), showUntil: Date.now() - HOUR }), "showUntil");

    // Saving the same form twice makes one offer.
    const body = offer();
    const first = await call(ctx.env, "/api/offers", { cookie, body });
    const second = await call(ctx.env, "/api/offers", { cookie, body });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(((await second.json()) as DailyOffer).id).toBe(((await first.json()) as DailyOffer).id);

    // Another tab still has the old version.
    const edited = await call(ctx.env, `/api/offers/${o.id}`, { method: "PUT", cookie, body: { ...fields(o), headline: "New words" } });
    expect(edited.status).toBe(200);
    const stale = await call(ctx.env, `/api/offers/${o.id}`, { method: "PUT", cookie, body: { ...fields(o), headline: "Old tab" } });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
  });

  it("escapes the owner's words", async () => {
    await clear();
    await createOk(offer({ headline: "<script>alert(1)</script>", subtext: '"><img src=x onerror=alert(1)>' }));
    const dialog = popup(await page())!;
    expect(dialog).not.toContain("<script>alert");
    expect(dialog).not.toContain("<img src=x");
    expect(dialog).toContain("&lt;script&gt;");
  });

  it("deletes an offer and its picture, with an audit row", async () => {
    await clear();
    const key = await upload(2);
    const o = await createOk(offer({ imageKey: key }));
    expect((await call(ctx.env, `/api/offers/${o.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA!.head(key)).toBeNull();
    expect(popup(await page())).toBeNull();
    const audit = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'offer.deleted'").first<{ n: number }>();
    expect(audit!.n).toBe(1);
  });

  it("is for the owner only", async () => {
    expect((await call(ctx.env, "/api/offers")).status).toBe(401);
    expect((await call(ctx.env, "/api/offers", { body: offer() })).status).toBe(401);
  });
});
