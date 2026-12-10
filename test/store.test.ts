import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../worker/app";
import { createTestContext, type TestContext } from "./helpers";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.dispose();
});

const get = (path: string, env: Env = ctx.env, host = "http://localhost") => app.request(`${host}${path}`, {}, env);

async function setShop(fields: Record<string, string | number | null>) {
  const sets = Object.keys(fields).map((k, i) => `${k} = ?${i + 1}`).join(", ");
  await ctx.env.DB.prepare(`UPDATE shop_settings SET ${sets} WHERE id = 1`).bind(...Object.values(fields)).run();
}

/** The JSON-LD block of a page, parsed. */
function jsonLd(html: string): Record<string, unknown> {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no JSON-LD");
  return JSON.parse(m[1]!) as Record<string, unknown>;
}

describe("store pages", () => {
  it("renders the home page with SEO tags and shop data", async () => {
    await setShop({ whatsapp_number: "919876543210", address_line: "12 Main Road", pincode: "621010", phone: "04327 222333" });
    const res = await get("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    const html = await res.text();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>Sri Vishnu Communications — mobiles &amp; home appliances in Thuraiyur, Tiruchirappalli</title>");
    expect(html).toContain('<link rel="canonical" href="http://localhost/"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain("https://wa.me/919876543210?text=");
    expect(html).toContain('href="tel:04327222333"');
    const ld = jsonLd(html);
    expect(ld["@type"]).toBe("ElectronicsStore");
    expect((ld.address as Record<string, string>).postalCode).toBe("621010");
  });

  it("hides the WhatsApp buttons until a number is set", async () => {
    await setShop({ whatsapp_number: "" });
    const html = await (await get("/")).text();
    expect(html).not.toContain("wa.me");
    await setShop({ whatsapp_number: "919876543210" });
  });

  it("escapes shop details typed in the admin, in HTML and in JSON-LD", async () => {
    const evil = `Sri </script><script>alert(1)</script> & "Co"`;
    await setShop({ shop_name: evil, tagline: "<img src=x onerror=alert(1)>" });
    const html = await (await get("/")).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(jsonLd(html).name).toBe(evil);
    await setShop({ shop_name: "Sri Vishnu Communications", tagline: "Mobiles and home appliances in Thuraiyur" });
  });

  it("renders the contact page", async () => {
    await setShop({ opening_hours: "Every day, 9:30 AM – 9:30 PM", map_url: "https://maps.app.goo.gl/abc" });
    const res = await get("/contact");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Contact &amp; directions");
    expect(html).toContain("Every day, 9:30 AM – 9:30 PM");
    expect(html).toContain('href="https://maps.app.goo.gl/abc"');
    expect(html).toContain('aria-current="page"');
  });

  it("answers unknown pages with a 404 page that is not indexed", async () => {
    const res = await get("/no-such-page");
    expect(res.status).toBe(404);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const html = await res.text();
    expect(html).toContain("Page not found");
    expect(html).toContain('content="noindex, nofollow"');
  });

  it("keeps API 404s as JSON", async () => {
    const res = await get("/api/nope");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("NOT_FOUND");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("serves robots.txt and sitemap.xml", async () => {
    const robots = await (await get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toContain("Sitemap: http://localhost/sitemap.xml");
    const sitemap = await get("/sitemap.xml");
    expect(sitemap.headers.get("content-type")).toContain("application/xml");
    const xml = await sitemap.text();
    expect(xml).toContain("<loc>http://localhost/</loc>");
    expect(xml).toContain("<loc>http://localhost/contact</loc>");
  });

  it("uses SITE_URL for canonical links and keeps other hosts out of search", async () => {
    const env = { ...ctx.env, SITE_URL: "https://www.example.in" } as Env;
    const onSite = await (await get("/", env, "https://www.example.in")).text();
    expect(onSite).toContain('<link rel="canonical" href="https://www.example.in/"');

    const elsewhere = await get("/", env, "https://sri-vishnu-store.example.workers.dev");
    expect(elsewhere.headers.get("x-robots-tag")).toBe("noindex");
    expect(await elsewhere.text()).toContain('content="noindex, nofollow"');
    expect(await (await get("/robots.txt", env, "https://sri-vishnu-store.example.workers.dev")).text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("fails loudly with a bad SITE_URL instead of publishing wrong links", async () => {
    const env = { ...ctx.env, SITE_URL: "www.example.in" } as Env;
    const res = await get("/", env);
    expect(res.status).toBe(500);
    expect(await res.text()).toContain("Something went wrong");
  });
});

describe("admin app", () => {
  const assets = { fetch: async () => new Response("<!doctype html><title>admin</title>") } as unknown as Fetcher;

  it("serves the admin index.html for every /admin path, never cached or indexed", async () => {
    const env = { ...ctx.env, ASSETS: assets } as Env;
    for (const path of ["/admin", "/admin/", "/admin/settings", "/admin/login"]) {
      const res = await get(path, env);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("<title>admin</title>");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    }
  });
});
