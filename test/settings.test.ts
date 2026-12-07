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
