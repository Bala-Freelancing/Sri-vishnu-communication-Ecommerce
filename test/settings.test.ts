import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ShopSettings } from "../shared/settings";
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

const current = async () => (await (await call(ctx.env, "/api/settings/shop", { cookie })).json()) as ShopSettings;

function input(s: ShopSettings, changes: Partial<Record<keyof ShopSettings, unknown>> = {}) {
  return { ...s, ...changes };
}

describe("shop settings", () => {
  it("needs a signed-in owner", async () => {
    expect((await call(ctx.env, "/api/settings/shop")).status).toBe(401);
    const s = await current();
    expect((await call(ctx.env, "/api/settings/shop", { method: "PUT", body: input(s) })).status).toBe(401);
  });

  it("starts with the shop name from the migration", async () => {
    const s = await current();
    expect(s.shopName).toBe("Sri Vishnu Communications");
    expect(s.city).toBe("Thuraiyur");
    expect(s.whatsappNumber).toBe("");
  });

  it("starts with the shop's Instagram, Facebook and X pages from migration 0020, audited", async () => {
    const s = await current();
    expect(s.instagramUrl).toBe("https://www.instagram.com/srivishnu.xiaomi/");
    expect(s.facebookUrl).toBe("https://www.facebook.com/people/Xiaomi-store-Thuraiyur/61559445590862/");
    expect(s.xUrl).toBe("https://x.com/srivishnuxiaomi");
    const row = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE details LIKE '%migration 0020%'").first<{ details: string }>();
    expect(JSON.parse(row!.details).changes.xUrl).toEqual(["", "https://x.com/srivishnuxiaomi"]);
  });

  it("shows the social pages in the footer, on the Contact page and to Google", async () => {
    const { app } = await import("../worker/app");
    const html = await (await app.request("https://shop.test/contact", {}, ctx.env)).text();
    for (const url of ["https://www.instagram.com/srivishnu.xiaomi/", "https://x.com/srivishnuxiaomi", "https://www.facebook.com/people/Xiaomi-store-Thuraiyur/61559445590862/"]) {
      // Footer, Contact page and the LocalBusiness sameAs.
      expect(html.split(`href="${url}"`).length - 1).toBe(2);
      expect(html).toContain(`"${url}"`);
    }
    expect(html).toContain(">X (Twitter)</a>");
  });

  it("shows each way to reach the shop in the footer with its icon, and the email as Email", async () => {
    const was = await current();
    await call(ctx.env, "/api/settings/shop", {
      method: "PUT",
      cookie,
      body: input(await current(), { email: "shop@example.in", whatsappNumber: "9876543210", phone: "04327 222222" }),
    });
    const { app } = await import("../worker/app");
    const html = await (await app.request("https://shop.test/", {}, ctx.env)).text();
    const footer = html.match(/<h2>Talk to us<\/h2>([\s\S]*?)<\/div>/)![1]!;
    const links = [...footer.matchAll(/<a class="ftr-contact"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1]!);
    expect(links.length).toBeGreaterThanOrEqual(6);
    // Every link starts with its icon, hidden from screen readers, then its word.
    for (const l of links) expect(l).toMatch(/^<svg class="contact-icon"[^>]*aria-hidden="true"/);
    for (const word of ["WhatsApp", "Email", "Instagram", "Facebook", "X (Twitter)"]) expect(links.some((l) => l.endsWith(`</svg>${word}`))).toBe(true);
    expect(footer).toContain('href="mailto:shop@example.in" title="shop@example.in"');
    expect(footer).not.toContain(">shop@example.in<");
    const back = await call(ctx.env, "/api/settings/shop", {
      method: "PUT",
      cookie,
      body: input(await current(), { email: was.email, whatsappNumber: was.whatsappNumber, phone: was.phone }),
    });
    expect(back.status).toBe(200);
  });

  it("keeps a social link clean of tracking, and keeps X when an older form leaves it out", async () => {
    const s = await current();
    const res = await call(ctx.env, "/api/settings/shop", {
      method: "PUT",
      cookie,
      body: input(s, { xUrl: "https://twitter.com/srivishnuxiaomi?s=21", instagramUrl: "https://instagram.com/srivishnu.xiaomi/?igsh=abc#top" }),
    });
    expect(res.status).toBe(200);
    const saved = (await res.json()) as ShopSettings;
    expect(saved.xUrl).toBe("https://twitter.com/srivishnuxiaomi");
    expect(saved.instagramUrl).toBe("https://instagram.com/srivishnu.xiaomi/");
    // A tab opened before the X field existed sends no xUrl: the link stays.
    const { xUrl: _x, ...old } = saved;
    const again = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: { ...old, xUrl: undefined, tagline: "Older tab" } });
    expect(again.status).toBe(200);
    expect((await current()).xUrl).toBe("https://twitter.com/srivishnuxiaomi");
    // An empty field removes it.
    const cleared = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: input(await current(), { xUrl: "" }) });
    expect(((await cleared.json()) as ShopSettings).xUrl).toBe("");
    const restore = await call(ctx.env, "/api/settings/shop", {
      method: "PUT",
      cookie,
      body: input(await current(), { xUrl: "https://x.com/srivishnuxiaomi", instagramUrl: "https://www.instagram.com/srivishnu.xiaomi/" }),
    });
    expect(restore.status).toBe(200);
  });

  it("saves, normalises the WhatsApp number and writes an audit row", async () => {
    const s = await current();
    const res = await call(ctx.env, "/api/settings/shop", {
      method: "PUT",
      cookie,
      body: input(s, { whatsappNumber: "098765 43210", pincode: "621010", openingHours: "Every day, 9:30 AM – 9:30 PM", latitude: 11.15, longitude: 78.6 }),
    });
    expect(res.status).toBe(200);
    const saved = (await res.json()) as ShopSettings;
    expect(saved.whatsappNumber).toBe("919876543210");
    expect(saved.updatedAt).toBeGreaterThan(s.updatedAt);
    expect(await current()).toEqual(saved);

    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'settings.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    const details = JSON.parse(audit!.details) as { changes: Record<string, [unknown, unknown]> };
    expect(details.changes.whatsappNumber).toEqual(["", "919876543210"]);
    expect(details.changes.shopName).toBeUndefined();
  });

  it("rejects a stale form (optimistic locking) and writes no audit row", async () => {
    const s = await current();
    const first = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: input(s, { tagline: "First tab" }) });
    expect(first.status).toBe(200);
    const audits = async () => (await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'settings.updated'").first<{ n: number }>())!.n;
    const before = await audits();
    const second = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: input(s, { tagline: "Second tab" }) });
    expect(second.status).toBe(409);
    expect(await errorCode(second)).toBe("CONFLICT");
    expect(await audits()).toBe(before);
    expect((await current()).tagline).toBe("First tab");
  });

  it.each([
    ["shopName", "  "],
    ["whatsappNumber", "12345"],
    ["pincode", "62101"],
    ["mapUrl", "javascript:alert(1)"],
    ["mapUrl", "http://maps.google.com"],
    ["instagramUrl", "not a link"],
    ["instagramUrl", "https://www.facebook.com/someone"],
    ["xUrl", "https://x.com/"],
    ["xUrl", "http://x.com/srivishnuxiaomi"],
    ["facebookUrl", "https://evil.example/facebook.com/page"],
    ["email", "shop@"],
    ["latitude", 123],
    ["phone", "<script>"],
    ["tagline", "x".repeat(121)],
  ])("rejects bad %s", async (key, value) => {
    const s = await current();
    const res = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, body: input(s, { [key]: value }) });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; fields: Record<string, string[]> } };
    expect(body.error.code).toBe("VALIDATION");
    expect(body.error.fields[key]?.length).toBeGreaterThan(0);
  });

  it("the database itself refuses malformed numbers and links", async () => {
    const bad = [
      ["whatsapp_number", "911234567890"],
      ["whatsapp_number", "9198765 4321"],
      ["pincode", "021010"],
      ["map_url", "javascript:alert(1)"],
      ["x_url", "javascript:alert(1)"],
    ];
    for (const [column, value] of bad) {
      await expect(ctx.env.DB.prepare(`UPDATE shop_settings SET ${column} = ?1 WHERE id = 1`).bind(value).run()).rejects.toThrow(/CHECK/);
    }
  });

  it("blocks cross-site writes", async () => {
    const s = await current();
    const res = await call(ctx.env, "/api/settings/shop", { method: "PUT", cookie, origin: "https://evil.example", body: input(s) });
    expect(res.status).toBe(403);
  });
});
