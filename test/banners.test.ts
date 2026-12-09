import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bannerStatus, type Banner } from "../shared/banners";
import { formatIst, fromIstInput, toIstInput } from "../shared/ist";
import { sniffImage } from "../worker/lib/image";
import { sniffVideo } from "../worker/lib/video";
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

const JPEG = (extra = 64) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: extra }, (_, i) => i % 251)]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
// "....ftypmp42" and the WebM/EBML marker.
const MP4 = (extra = 64) => new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, ...Array.from({ length: extra }, (_, i) => i % 251)]);
const MOV = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 1, 2, 3]);
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 9, 9, 9, 0x57, 0x45, 0x42, 0x50, 1, 2]);

function upload(bytes: Uint8Array | string, opts: { cookie?: string | null; origin?: string | null; type?: string } = {}) {
  const headers = new Headers({ "Content-Type": opts.type ?? "image/jpeg" });
  if (opts.origin !== null) headers.set("Origin", opts.origin ?? ORIGIN);
  const c = opts.cookie === undefined ? cookie : opts.cookie;
  if (c) headers.set("Cookie", c);
  return app.request(`${ORIGIN}/api/media`, { method: "POST", headers, body: bytes }, ctx.env);
}

async function uploadKey(bytes: Uint8Array = JPEG()): Promise<string> {
  const res = await upload(bytes);
  expect(res.status).toBe(201);
  return ((await res.json()) as { key: string }).key;
}

let uidCounter = 0;
const uid = () => `banner-uid-${++uidCounter}-xxxxxxxx`;

function body(extra: Record<string, unknown> = {}) {
  return {
    headline: "Redmi Note 15 Pro is here",
    subtext: "",
    launchAt: null,
    productId: null,
    theme: "light",
    imageKey: "",
    imageAlt: "",
    isActive: true,
    showFrom: null,
    showUntil: null,
    ...extra,
  };
}

const create = (extra: Record<string, unknown> = {}, id = uid()) => call(ctx.env, "/api/banners", { cookie, body: { ...body(extra), uid: id } });
const createOk = async (extra: Record<string, unknown> = {}) => {
  const res = await create(extra);
  expect(res.status).toBe(201);
  return (await res.json()) as Banner;
};
const list = async () => (await (await call(ctx.env, "/api/banners", { cookie })).json()) as Banner[];
const auditCount = async (action: string) =>
  (await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?1").bind(action).first<{ n: number }>())!.n;
const home = async () => (await app.request(`${ORIGIN}/`, {}, ctx.env)).text();
const clearBanners = () => ctx.env.DB.prepare("DELETE FROM banners").run();

describe("pure helpers", () => {
  it("knows what the bytes are, ignoring the claimed type", () => {
    expect(sniffImage(JPEG())?.ext).toBe("jpg");
    expect(sniffImage(PNG)?.ext).toBe("png");
    expect(sniffImage(WEBP)?.ext).toBe("webp");
    expect(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
    // A RIFF file that is not WebP (a WAV, say).
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toBeNull();
  });
  it("reports where a banner stands", () => {
    const now = 1_800_000_000_000;
    const b = (isActive: boolean, showFrom: number | null, showUntil: number | null) => ({ isActive, showFrom, showUntil });
    expect(bannerStatus(b(true, null, null), now)).toBe("live");
    expect(bannerStatus(b(false, null, null), now)).toBe("hidden");
    expect(bannerStatus(b(true, now + 1, null), now)).toBe("scheduled");
    expect(bannerStatus(b(true, null, now), now)).toBe("expired");
    expect(bannerStatus(b(true, now - 5, now + 5), now)).toBe("live");
  });
  it("converts between India time and stored UTC milliseconds", () => {
    // 11:00 IST is 05:30 UTC.
    const ms = Date.UTC(2026, 11, 12, 5, 30);
    expect(toIstInput(ms)).toBe("2026-12-12T11:00");
    expect(fromIstInput("2026-12-12T11:00")).toBe(ms);
    expect(fromIstInput("")).toBeNull();
    expect(fromIstInput("12/12/2026")).toBeNaN();
    expect(toIstInput(null)).toBe("");
    expect(formatIst(ms)).toMatch(/^12 Dec 2026, 11:00 am$/i);
    // Late evening UTC is the next day in India.
    expect(formatIst(Date.UTC(2026, 0, 1, 20, 0))).toMatch(/^2 Jan 2026, 1:30 am$/i);
  });
});

describe("picture upload", () => {
  it("needs a signed-in owner and the site's own origin", async () => {
    expect((await upload(JPEG(), { cookie: null })).status).toBe(401);
    expect((await upload(JPEG(), { origin: "https://evil.example" })).status).toBe(403);
    expect((await upload(JPEG(), { origin: null })).status).toBe(403);
  });

  it("stores a real picture under a random name, serves it, and writes an audit row", async () => {
    const before = await auditCount("media.uploaded");
    const res = await upload(PNG, { type: "text/plain" });
    expect(res.status).toBe(201);
    const { key, url } = (await res.json()) as { key: string; url: string };
    expect(key).toMatch(/^[0-9a-f]{32}\.png$/);
    expect(url).toBe(`/media/${key}`);
    expect(await auditCount("media.uploaded")).toBe(before + 1);

    const served = await app.request(`${ORIGIN}/media/${key}`, {}, ctx.env);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);
  });

  it("gives every upload its own name", async () => {
    expect(await uploadKey()).not.toBe(await uploadKey());
  });

  it("refuses files that are not JPEG, PNG or WebP, whatever they claim to be", async () => {
    for (const bytes of ["<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>", "<html><script>alert(1)</script></html>", "GIF89a....", "just text"]) {
      const res = await upload(bytes, { type: "image/jpeg" });
      expect(res.status).toBe(415);
      expect(await errorCode(res)).toBe("NOT_AN_IMAGE");
    }
  });

  it("refuses an empty body and one over 2 MB", async () => {
    expect((await upload(new Uint8Array(0))).status).toBe(400);
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    const res = await upload(big);
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a picture just under the limit, while ordinary JSON bodies stay capped at 64 KB", async () => {
    const nearLimit = new Uint8Array(2 * 1024 * 1024 - 16);
    nearLimit.set([0xff, 0xd8, 0xff]);
    expect((await upload(nearLimit)).status).toBe(201);
    const huge = JSON.stringify({ headline: "x".repeat(70_000) });
    expect((await call(ctx.env, "/api/banners", { cookie, rawBody: huge })).status).toBe(413);
  });

  it("answers 404 for unknown, malformed and path-like names", async () => {
    for (const name of ["0123456789abcdef0123456789abcdef.jpg", "short.jpg", "..%2Fsecrets", "0123456789abcdef0123456789abcdef.svg", "UPPERCASE0123456789ABCDEF01234567.jpg"]) {
      expect((await app.request(`${ORIGIN}/media/${name}`, {}, ctx.env)).status, name).toBe(404);
    }
  });
});

describe("banner API", () => {
  it("needs a signed-in owner", async () => {
    expect((await call(ctx.env, "/api/banners")).status).toBe(401);
    expect((await call(ctx.env, "/api/banners", { body: { ...body(), uid: uid() } })).status).toBe(401);
    expect((await call(ctx.env, "/api/banners/1", { method: "DELETE" })).status).toBe(401);
    expect((await call(ctx.env, "/api/banners/product-options")).status).toBe(401);
  });

  it("creates a banner at the end of the list with an audit row", async () => {
    await clearBanners();
    const before = await auditCount("banner.created");
    const first = await createOk({ headline: "First" });
    const second = await createOk({ headline: "Second", theme: "dark", subtext: "Pre-book today" });
    expect(second.position).toBeGreaterThan(first.position);
    expect(second.theme).toBe("dark");
    expect((await list()).map((b) => b.headline)).toEqual(["First", "Second"]);
    expect(await auditCount("banner.created")).toBe(before + 2);
  });

  it("returns the first banner when the same form is saved twice", async () => {
    await clearBanners();
    const id = uid();
    const a = await create({ headline: "Once" }, id);
    const b = await create({ headline: "Once" }, id);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(((await b.json()) as Banner).id).toBe(((await a.json()) as Banner).id);
    expect(await list()).toHaveLength(1);
    const audits = await ctx.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'banner.created' AND details LIKE ?1").bind(`%${id}%`).first<{ n: number }>();
    expect(audits!.n).toBe(1);
  });

  it("validates every field and reports them by name", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ headline: "   " }, "headline"],
      [{ headline: "x".repeat(81) }, "headline"],
      [{ subtext: "x".repeat(201) }, "subtext"],
      [{ theme: "neon" }, "theme"],
      [{ imageKey: "../../etc/passwd" }, "imageKey"],
      [{ imageKey: "0123456789abcdef0123456789abcdef.svg" }, "imageKey"],
      [{ launchAt: 12345 }, "launchAt"],
      [{ launchAt: 1.5 }, "launchAt"],
      [{ showFrom: 2_000_000_000_000, showUntil: 1_900_000_000_000 }, "showUntil"],
      [{ showFrom: 2_000_000_000_000, showUntil: 2_000_000_000_000 }, "showUntil"],
      [{ productId: 0 }, "productId"],
      [{ isActive: "yes" }, "isActive"],
    ];
    for (const [extra, field] of cases) {
      const res = await create(extra);
      expect(res.status, JSON.stringify(extra)).toBe(400);
      const err = (await res.json()) as { error: { fields?: Record<string, string[]> } };
      expect(Object.keys(err.error.fields ?? {}), JSON.stringify(extra)).toContain(field);
    }
  });

  it("refuses a product or picture that does not exist", async () => {
    const noProduct = await create({ productId: 999999 });
    expect(noProduct.status).toBe(400);
    expect(Object.keys(((await noProduct.json()) as { error: { fields: object } }).error.fields)).toContain("productId");
    const noPicture = await create({ imageKey: "0123456789abcdef0123456789abcdef.jpg" });
    expect(noPicture.status).toBe(400);
    expect(Object.keys(((await noPicture.json()) as { error: { fields: object } }).error.fields)).toContain("imageKey");
  });

  it("edits a banner, writes the changes to the audit log, and rejects a stale form", async () => {
    await clearBanners();
    const b = await createOk({ headline: "Old headline" });
    const edit = (extra: Record<string, unknown>, updatedAt = b.updatedAt) =>
      call(ctx.env, `/api/banners/${b.id}`, { method: "PUT", cookie, body: { ...body(extra), updatedAt } });

    const ok = await edit({ headline: "New headline", subtext: "Hello" });
    expect(ok.status).toBe(200);
    const saved = (await ok.json()) as Banner;
    expect(saved.headline).toBe("New headline");
    expect(saved.updatedAt).toBeGreaterThan(b.updatedAt);
    const audit = await ctx.env.DB.prepare("SELECT details FROM audit_log WHERE action = 'banner.updated' ORDER BY id DESC LIMIT 1").first<{ details: string }>();
    expect((JSON.parse(audit!.details) as { changes: Record<string, unknown> }).changes.headline).toEqual(["Old headline", "New headline"]);

    const before = await auditCount("banner.updated");
    const stale = await edit({ headline: "Lost update" });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("CONFLICT");
    expect(await auditCount("banner.updated")).toBe(before);
    expect((await list())[0]!.headline).toBe("New headline");
  });

  it("answers 404 for a banner that does not exist", async () => {
    expect((await call(ctx.env, "/api/banners/999999", { cookie })).status).toBe(404);
    expect((await call(ctx.env, "/api/banners/999999", { method: "PUT", cookie, body: { ...body(), updatedAt: 1 } })).status).toBe(404);
    expect((await call(ctx.env, "/api/banners/999999", { method: "DELETE", cookie })).status).toBe(404);
    expect((await call(ctx.env, "/api/banners/abc", { cookie })).status).toBe(404);
  });

  it("removes the old picture when it is replaced or the banner is deleted, but never one still in use", async () => {
    await clearBanners();
    const first = await uploadKey();
    const second = await uploadKey(PNG);
    const b = await createOk({ imageKey: first, imageAlt: "Phone" });
    expect(await ctx.env.MEDIA.head(first)).not.toBeNull();

    const replaced = await call(ctx.env, `/api/banners/${b.id}`, { method: "PUT", cookie, body: { ...body({ imageKey: second, imageAlt: "Phone" }), updatedAt: b.updatedAt } });
    expect(replaced.status).toBe(200);
    expect(await ctx.env.MEDIA.head(first)).toBeNull();
    expect(await ctx.env.MEDIA.head(second)).not.toBeNull();

    // A second banner that (wrongly) shares the picture keeps it alive when the first is deleted.
    const twin = await createOk({ imageKey: second });
    expect((await call(ctx.env, `/api/banners/${b.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA.head(second)).not.toBeNull();
    expect((await call(ctx.env, `/api/banners/${twin.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA.head(second)).toBeNull();
  });

  it("deletes with an audit row", async () => {
    await clearBanners();
    const b = await createOk({ headline: "Going away" });
    const before = await auditCount("banner.deleted");
    expect((await call(ctx.env, `/api/banners/${b.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await list()).toHaveLength(0);
    expect(await auditCount("banner.deleted")).toBe(before + 1);
  });

  it("reorders, and refuses a list that is not exactly today's banners", async () => {
    await clearBanners();
    const a = await createOk({ headline: "A" });
    const b = await createOk({ headline: "B" });
    const c = await createOk({ headline: "C" });
    const put = (ids: number[]) => call(ctx.env, "/api/banners/order", { method: "PUT", cookie, body: { ids } });

    const ok = await put([c.id, a.id, b.id]);
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as Banner[]).map((x) => x.headline)).toEqual(["C", "A", "B"]);
    expect((await list()).map((x) => x.headline)).toEqual(["C", "A", "B"]);

    for (const ids of [[a.id, b.id], [a.id, a.id, b.id], [a.id, b.id, c.id, 99999], [a.id, b.id, 99999]]) {
      const res = await put(ids);
      expect(res.status, JSON.stringify(ids)).toBe(409);
    }
    expect((await list()).map((x) => x.headline)).toEqual(["C", "A", "B"]);
    expect(await auditCount("banner.reordered")).toBeGreaterThan(0);
  });

  it("lists products to link, drafts included", async () => {
    const now = Date.now();
    await ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, category_id, status, created_at, updated_at) VALUES ('uid-draft-xxxx','draft-phone','Draft Phone',1,'draft',?1,?1)").bind(now).run();
    const res = await call(ctx.env, "/api/banners/product-options", { cookie });
    expect(((await res.json()) as { name: string }[]).map((p) => p.name)).toContain("Draft Phone");
  });
});

describe("store home page banners", () => {
  it("shows nothing when there are no banners", async () => {
    await clearBanners();
    expect(await home()).not.toContain('class="banners"');
  });

  it("shows live banners in the owner's order and hides hidden, scheduled and ended ones", async () => {
    await clearBanners();
    const now = Date.now();
    const hour = 3_600_000;
    await createOk({ headline: "Live one" });
    await createOk({ headline: "Hidden one", isActive: false });
    await createOk({ headline: "Scheduled one", showFrom: now + hour });
    await createOk({ headline: "Ended one", showFrom: now - 2 * hour, showUntil: now - hour });
    await createOk({ headline: "Live two", showFrom: now - hour, showUntil: now + hour });
    const html = await home();
    expect(html).toContain("Live one");
    expect(html).toContain("Live two");
    expect(html.indexOf("Live one")).toBeLessThan(html.indexOf("Live two"));
    for (const hidden of ["Hidden one", "Scheduled one", "Ended one"]) expect(html).not.toContain(hidden);
    expect(html).toContain('class="banner-dots"');
  });

  it("shows at most five, and no dots for a single banner", async () => {
    await clearBanners();
    for (let i = 1; i <= 7; i++) await createOk({ headline: `Banner number ${i}` });
    const html = await home();
    expect((html.match(/<article class="banner /g) ?? []).length).toBe(5);
    expect(html).not.toContain("Banner number 6");
    await clearBanners();
    await createOk({ headline: "Only one" });
    expect(await home()).not.toContain('class="banner-dots"');
  });

  it("writes the launch time in India time and a Book now link naming the product", async () => {
    await clearBanners();
    const now = Date.now();
    await ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, category_id, status, created_at, updated_at) VALUES ('uid-pub-xxxxxx','launch-phone','Launch Phone 5G',1,'published',?1,?1)").bind(now).run();
    const product = await ctx.env.DB.prepare("SELECT id FROM products WHERE slug = 'launch-phone'").first<{ id: number }>();
    const key = await uploadKey();
    await createOk({ kind: "launch", headline: "Launch Phone is coming", productId: product!.id, launchAt: Date.UTC(2030, 11, 12, 5, 30), imageKey: key, imageAlt: "Launch Phone, front" });
    const html = await home();
    expect(html).toContain("Launching 12 Dec 2030, 11:00 am");
    expect(html).toContain('href="/products/launch-phone"');
    expect(html).toContain(`src="/media/${key}"`);
    expect(html).toContain('alt="Launch Phone, front"');
    const link = html.match(/href="(https:\/\/wa\.me\/919876543210\?text=[^"]+)"/)![1]!;
    const text = decodeURIComponent(link.split("text=")[1]!);
    expect(text).toContain("Launch Phone 5G");
    expect(text).toContain("12 Dec 2030, 11:00 am");
  });

  it("does not link a product that is still a draft, and hides Book now without a WhatsApp number", async () => {
    await clearBanners();
    const draft = await ctx.env.DB.prepare("SELECT id FROM products WHERE slug = 'draft-phone'").first<{ id: number }>();
    await createOk({ headline: "Secret launch", productId: draft!.id });
    expect(await home()).not.toContain("/products/draft-phone");
    await ctx.env.DB.prepare("UPDATE shop_settings SET whatsapp_number = '' WHERE id = 1").run();
    expect(await home()).not.toContain("Book now");
    await ctx.env.DB.prepare("UPDATE shop_settings SET whatsapp_number = '919876543210' WHERE id = 1").run();
  });

  it("escapes banner text", async () => {
    await clearBanners();
    await createOk({ headline: `<script>alert(1)</script> "Phone"`, subtext: "<img src=x onerror=alert(1)>", imageAlt: `"><script>x</script>` });
    const html = await home();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>x</script>");
  });

  it("deleting a product leaves its banner standing, without the link", async () => {
    await clearBanners();
    const now = Date.now();
    await ctx.env.DB.prepare("INSERT INTO products (uid, slug, name, category_id, status, created_at, updated_at) VALUES ('uid-gone-xxxxxx','gone-phone','Gone Phone',1,'published',?1,?1)").bind(now).run();
    const p = await ctx.env.DB.prepare("SELECT id FROM products WHERE slug = 'gone-phone'").first<{ id: number }>();
    await createOk({ headline: "Orphan banner", productId: p!.id });
    await ctx.env.DB.prepare("DELETE FROM products WHERE id = ?1").bind(p!.id).run();
    const html = await home();
    expect(html).toContain("Orphan banner");
    expect(html).not.toContain("gone-phone");
  });
});

function uploadVideo(bytes: Uint8Array, opts: { cookie?: string | null; origin?: string | null; env?: TestContext["env"]; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ "Content-Type": "video/mp4", ...(opts.headers ?? {}) });
  if (opts.origin !== null) headers.set("Origin", opts.origin ?? ORIGIN);
  const c = opts.cookie === undefined ? cookie : opts.cookie;
  if (c) headers.set("Cookie", c);
  return app.request(`${ORIGIN}/api/media/video`, { method: "POST", headers, body: bytes }, opts.env ?? ctx.env);
}
async function videoKey(bytes: Uint8Array = MP4()): Promise<string> {
  const res = await uploadVideo(bytes);
  expect(res.status).toBe(201);
  return ((await res.json()) as { key: string }).key;
}

describe("launch video", () => {
  it("knows an MP4 and a WebM by their bytes, and refuses QuickTime and web pages", () => {
    expect(sniffVideo(MP4())?.ext).toBe("mp4");
    expect(sniffVideo(WEBM)?.ext).toBe("webm");
    expect(sniffVideo(MOV)).toBeNull();
    expect(sniffVideo(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffVideo(new Uint8Array([]))).toBeNull();
    expect(sniffVideo(JPEG())).toBeNull();
  });

  it("needs a signed-in owner and the site's own origin", async () => {
    expect((await uploadVideo(MP4(), { cookie: null })).status).toBe(401);
    expect((await uploadVideo(MP4(), { origin: "https://evil.example" })).status).toBe(403);
  });

  it("stores a real video, whatever the header claims, and refuses other files", async () => {
    const key = await videoKey(MP4());
    expect(key).toMatch(/^[0-9a-f]{32}\.mp4$/);
    expect((await ctx.env.MEDIA.head(key))?.httpMetadata?.contentType).toBe("video/mp4");
    const webm = await uploadVideo(WEBM, { headers: { "Content-Type": "text/html" } });
    expect(webm.status).toBe(201);
    expect(((await webm.json()) as { key: string }).key).toMatch(/\.webm$/);
    expect((await uploadVideo(MOV)).status).toBe(415);
    expect((await uploadVideo(JPEG())).status).toBe(415);
    expect((await uploadVideo(new Uint8Array([]))).status).toBe(400);
  });

  it("refuses a video over the size limit", async () => {
    const big = MP4(20 * 1024 * 1024);
    const res = await uploadVideo(big);
    expect(res.status).toBe(413);
  });

  it("serves the whole video, and the parts a player asks for", async () => {
    const bytes = MP4(200);
    const key = await videoKey(bytes);
    const whole = await app.request(`${ORIGIN}/media/${key}`, {}, ctx.env);
    expect(whole.status).toBe(200);
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(whole.headers.get("content-type")).toBe("video/mp4");
    expect(whole.headers.get("content-length")).toBe(String(bytes.length));

    const part = await app.request(`${ORIGIN}/media/${key}`, { headers: { Range: "bytes=0-9" } }, ctx.env);
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-9/${bytes.length}`);
    expect(part.headers.get("content-length")).toBe("10");
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(bytes.slice(0, 10));

    const from = await app.request(`${ORIGIN}/media/${key}`, { headers: { Range: "bytes=100-" } }, ctx.env);
    expect(from.status).toBe(206);
    expect(from.headers.get("content-range")).toBe(`bytes 100-${bytes.length - 1}/${bytes.length}`);
    expect(new Uint8Array(await from.arrayBuffer())).toEqual(bytes.slice(100));

    const tail = await app.request(`${ORIGIN}/media/${key}`, { headers: { Range: "bytes=-20" } }, ctx.env);
    expect(tail.status).toBe(206);
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(bytes.slice(-20));

    const past = await app.request(`${ORIGIN}/media/${key}`, { headers: { Range: `bytes=${bytes.length + 10}-` } }, ctx.env);
    expect(past.status).toBe(416);
  });

  it("saves a video on a banner, shows it in the store, and removes it with the banner", async () => {
    await clearBanners();
    const key = await videoKey();
    const poster = await uploadKey();
    const b = await createOk({ kind: "launch", headline: "Video launch", videoKey: key, imageKey: poster, imageAlt: "Phone front" });
    expect(b.videoKey).toBe(key);
    expect((await list())[0]!.videoKey).toBe(key);

    const html = await home();
    expect(html).toContain(`<video src="/media/${key}"`);
    expect(html).toContain(`poster="/media/${poster}"`);
    expect(html).toContain("/static/banner.js");
    expect(html).not.toContain(`<img src="/media/${poster}"`);

    expect((await call(ctx.env, `/api/banners/${b.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA.head(key)).toBeNull();
    expect(await home()).not.toContain("/static/banner.js");
  });

  it("removes the old video when it is replaced or taken off, but keeps one another banner uses", async () => {
    await clearBanners();
    const first = await videoKey();
    const second = await videoKey(WEBM);
    const b = await createOk({ kind: "launch", videoKey: first });
    const swap = (id: number, v: string, at: number) => call(ctx.env, `/api/banners/${id}`, { method: "PUT", cookie, body: { ...body({ videoKey: v }), updatedAt: at } });

    const replaced = await swap(b.id, second, b.updatedAt);
    expect(replaced.status).toBe(200);
    expect(await ctx.env.MEDIA.head(first)).toBeNull();

    const twin = await createOk({ kind: "launch", videoKey: second });
    const cleared = await swap(b.id, "", ((await replaced.json()) as Banner).updatedAt);
    expect(cleared.status).toBe(200);
    expect(await ctx.env.MEDIA.head(second)).not.toBeNull();
    expect((await call(ctx.env, `/api/banners/${twin.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await ctx.env.MEDIA.head(second)).toBeNull();
  });

  it("refuses a video name that is malformed or was never uploaded", async () => {
    const bad = await create({ videoKey: "../../etc/passwd" });
    expect(bad.status).toBe(400);
    expect((await create({ videoKey: "0123456789abcdef0123456789abcdef.mov" })).status).toBe(400);
    const missing = await create({ videoKey: "0123456789abcdef0123456789abcdef.mp4" });
    expect(missing.status).toBe(400);
    expect(Object.keys(((await missing.json()) as { error: { fields: object } }).error.fields)).toContain("videoKey");
  });

  it("still accepts a banner from an older admin page that sends no video field", async () => {
    const old = body();
    const res = await call(ctx.env, "/api/banners", { cookie, body: { ...old, uid: uid() } });
    expect(res.status).toBe(201);
    expect(((await res.json()) as Banner).videoKey).toBe("");
  });
});

describe("new launch is separate from ordinary banners", () => {
  const listKind = async (kind: string) => (await (await call(ctx.env, `/api/banners?kind=${kind}`, { cookie })).json()) as Banner[];

  it("keeps launches and banners in their own lists", async () => {
    await clearBanners();
    await createOk({ headline: "Festival offer" });
    await createOk({ kind: "launch", headline: "New phone", launchAt: Date.UTC(2030, 11, 12, 5, 30) });
    expect((await listKind("banner")).map((b) => b.headline)).toEqual(["Festival offer"]);
    expect((await listKind("launch")).map((b) => [b.headline, b.kind])).toEqual([["New phone", "launch"]]);
    expect(await list()).toHaveLength(2);
  });

  it("refuses a launch date or video on an ordinary banner, on create and on edit", async () => {
    expect((await create({ launchAt: Date.UTC(2030, 11, 12, 5, 30) })).status).toBe(400);
    const b = await createOk({ headline: "Plain" });
    const res = await call(ctx.env, `/api/banners/${b.id}`, { method: "PUT", cookie, body: { ...body({ launchAt: Date.UTC(2030, 11, 12, 5, 30) }), updatedAt: b.updatedAt } });
    expect(res.status).toBe(400);
  });

  it("never changes the kind of an existing item", async () => {
    const b = await createOk({ kind: "launch", headline: "Stays a launch" });
    const res = await call(ctx.env, `/api/banners/${b.id}`, { method: "PUT", cookie, body: { ...body({ headline: "Stays a launch" }), kind: "banner", updatedAt: b.updatedAt } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Banner).kind).toBe("launch");
  });

  it("orders each kind on its own", async () => {
    await clearBanners();
    const a = await createOk({ headline: "Banner A" });
    const b = await createOk({ headline: "Banner B" });
    const l = await createOk({ kind: "launch", headline: "Launch L" });
    const wrong = await call(ctx.env, "/api/banners/order", { method: "PUT", cookie, body: { kind: "banner", ids: [b.id, a.id, l.id] } });
    expect(wrong.status).toBe(409);
    const ok = await call(ctx.env, "/api/banners/order", { method: "PUT", cookie, body: { kind: "banner", ids: [b.id, a.id] } });
    expect(ok.status).toBe(200);
    expect((await listKind("banner")).map((x) => x.headline)).toEqual(["Banner B", "Banner A"]);
  });

  it("shows launches first on the home page, Book now only on launches", async () => {
    await clearBanners();
    await createOk({ headline: "Everyday offer" });
    await createOk({ kind: "launch", headline: "Brand new phone", launchAt: Date.UTC(2030, 11, 12, 5, 30) });
    const html = await home();
    expect(html.indexOf("Brand new phone")).toBeGreaterThan(-1);
    expect(html.indexOf("Brand new phone")).toBeLessThan(html.indexOf("Everyday offer"));
    expect(html.match(/Book now/g)).toHaveLength(1);
    expect(html.match(/Launching 12 Dec 2030/g)).toHaveLength(1);
  });

  it("hides a launch when the owner switches it off", async () => {
    await clearBanners();
    const l = await createOk({ kind: "launch", headline: "Switch me off" });
    expect(await home()).toContain("Switch me off");
    const off = await call(ctx.env, `/api/banners/${l.id}`, { method: "PUT", cookie, body: { ...body({ headline: "Switch me off", isActive: false }), updatedAt: l.updatedAt } });
    expect(off.status).toBe(200);
    expect(await home()).not.toContain("Switch me off");
  });
});

describe("without picture storage (R2 not switched on)", () => {
  // The deployed Worker has no MEDIA binding until R2 is enabled on the account.
  const off = () => ({ ...ctx.env, MEDIA: undefined }) as unknown as typeof ctx.env;

  it("says so on upload, and serves no pictures", async () => {
    const res = await app.request(`${ORIGIN}/api/media`, { method: "POST", headers: { Origin: ORIGIN, Cookie: cookie, "Content-Type": "image/jpeg" }, body: JPEG() }, off());
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("STORAGE_OFF");
    expect((await app.request(`${ORIGIN}/media/0123456789abcdef0123456789abcdef.jpg`, {}, off())).status).toBe(404);
  });

  it("still creates, edits and deletes banners that have no picture, and shows them", async () => {
    await clearBanners();
    const created = await call(off(), "/api/banners", { cookie, body: { ...body({ headline: "No storage yet" }), uid: uid() } });
    expect(created.status).toBe(201);
    const b = (await created.json()) as Banner;
    const edited = await call(off(), `/api/banners/${b.id}`, { method: "PUT", cookie, body: { ...body({ headline: "Still fine" }), updatedAt: b.updatedAt } });
    expect(edited.status).toBe(200);
    expect(await (await app.request(`${ORIGIN}/`, {}, off())).text()).toContain("Still fine");
    expect((await call(off(), `/api/banners/${b.id}`, { method: "DELETE", cookie })).status).toBe(204);
  });

  it("refuses a banner that names a picture it cannot check", async () => {
    const res = await call(off(), "/api/banners", { cookie, body: { ...body({ imageKey: "0123456789abcdef0123456789abcdef.jpg" }), uid: uid() } });
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("STORAGE_OFF");
  });
});
