import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../worker/app";
import { call, createTestContext, createUser, login, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
let cookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  cookie = await login(ctx.env, await createUser(ctx.env));
  await ctx.env.DB.prepare("UPDATE shop_settings SET latitude = 11.1435, longitude = 78.5962 WHERE id = 1").run();
});
afterAll(async () => {
  await ctx.dispose();
});
const get = (path: string) => app.request(`${ORIGIN}${path}`, {}, ctx.env);

describe("contact and pre-booking pages", () => {
  it("shows the showroom on a Google map beside the details, and the CSP allows only that frame", async () => {
    const res = await get("/contact");
    const html = await res.text();
    expect(html).toContain('<div class="wrap contact-grid">');
    expect(html).toMatch(/<iframe class="contact-map" src="https:\/\/www\.google\.com\/maps\/embed\?origin=mfe&amp;pb=!1m3!2m1!1s11\.1435%2C78\.5962!6i16" title="Map: [^"]+" width="640" height="480" loading="lazy"/);
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toContain("frame-src https://www.google.com");
    expect(csp).toContain("script-src 'self'");
    // Pages with their own WhatsApp step have no floating button over them.
    expect(html).not.toContain("data-wa-float");
  });

  it("shows the WhatsApp number beside the phone in the contact details and the footer", async () => {
    await ctx.env.DB.prepare("UPDATE shop_settings SET phone = '9629843545', whatsapp_number = '919943697694', email = 'shop@example.in', opening_hours = '9.30 AM - 9.30 PM' WHERE id = 1").run();
    const contact = await (await get("/contact")).text();
    expect(contact).toContain("<dt>WhatsApp</dt>");
    expect(contact).toContain(">99436 97694</a>");
    expect(contact).toContain("<dt>Open</dt><dd>9.30 AM - 9.30 PM</dd>");
    expect(contact).toContain("mailto:shop@example.in");
    const home = await (await get("/")).text();
    const footer = home.slice(home.indexOf('<footer class="ftr">'));
    expect(footer).toMatch(/<a class="ftr-contact" href="tel:9629843545"><svg class="contact-icon"[\s\S]*?<\/svg>9629843545<\/a>/);
    expect(footer).toContain(">99436 97694</a>");
    expect(footer).toContain("Open 9.30 AM - 9.30 PM");
    // Ordinary pages keep the floating button; cart.js moves it aside over the banner and footer.
    expect(home).toContain("data-wa-float");
    for (const path of ["/cart", "/pre-book"]) expect(await (await get(path)).text()).not.toContain("data-wa-float");
  });

  it("explains the steps, suggests switched-on launches, and shows a pre-booking's status", async () => {
    const launch = await call(ctx.env, "/api/banners", {
      cookie,
      body: { uid: "polish-launch-uid-1", kind: "launch", headline: "Galaxy S26 is coming", subtext: "", launchAt: null, productId: null, theme: "light", imageKey: "", imageAlt: "", isActive: true, showFrom: null, showUntil: null },
    });
    expect(launch.status).toBe(201);
    const html = await (await get("/pre-book")).text();
    expect(html).toContain('<ol class="steps">');
    expect(html).toContain('list="launches"');
    expect(html).toContain('<datalist id="launches"><option value="Galaxy S26 is coming"></option></datalist>');
    expect(html).toContain("Send pre-booking request");
    expect(html).toContain('class="privacy-note"');

    const form = new URLSearchParams({ uid: "polish-booking-uid-1", item: "Galaxy S26", name: "Meena", phone: "9876543210", note: "" });
    const saved = await app.request(`${ORIGIN}/pre-book`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.77" }, body: form }, ctx.env);
    expect(saved.status).toBe(303);
    const done = await (await get(saved.headers.get("location")!)).text();
    expect(done).toContain('<p class="booking-status"><span>Status</span><strong>Received: the shop will confirm it with you</strong></p>');
  });
});
