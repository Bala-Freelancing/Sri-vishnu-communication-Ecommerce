import { Hono } from "hono";
import { bannerOrderSchema, createBannerSchema, updateBannerSchema, type Banner, type BannerKind } from "../../shared/banners";
import { AppError } from "../lib/errors";
import { conflict, diff, notFound } from "../lib/db";
import { audit, auditIfChanged, idParam, nextStamp, type Ctx } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { mediaBucket } from "./media";
import { BANNER_SELECT, getBanner, listBanners, toBanner } from "../services/banners";
import type { AppEnv } from "../types";

export const bannerRoutes = new Hono<AppEnv>();
bannerRoutes.use("*", requireAuth);

/** The most banners the owner can keep; delete old ones to add more. */
const MAX_BANNERS = 50;

const invalid = (field: string, message: string) => new AppError(400, "VALIDATION", message, { fields: { [field]: [message] } });

/** A launch date and a video belong to launches only. */
function checkKind(kind: BannerKind, input: { launchAt: number | null; videoKey: string }) {
  if (kind === "banner" && input.launchAt !== null) throw invalid("launchAt", "A launch date belongs on a new launch, not a banner");
  if (kind === "banner" && input.videoKey !== "") throw invalid("videoKey", "A video belongs on a new launch, not a banner");
}

/** The linked product and the picture must exist, so a banner never points at nothing. */
async function checkReferences(c: Ctx, productId: number | null, imageKey: string, videoKey: string, current = { imageKey: "", videoKey: "" }) {
  if (productId !== null) {
    const product = await c.env.DB.prepare("SELECT 1 AS ok FROM products WHERE id = ?1").bind(productId).first();
    if (!product) throw invalid("productId", "Choose a product from the list");
  }
  if (imageKey !== "" && imageKey !== current.imageKey && !(await mediaBucket(c).head(imageKey))) {
    throw invalid("imageKey", "Upload the picture again");
  }
  if (videoKey !== "" && videoKey !== current.videoKey && !(await mediaBucket(c).head(videoKey))) {
    throw invalid("videoKey", "Upload the video again");
  }
}

/** Removes a picture or video nothing uses any more. Best effort: a leftover file costs nothing but space. */
async function releaseFile(c: Ctx, key: string) {
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  if (key === "" || !bucket) return;
  try {
    const inUse = await c.env.DB.prepare("SELECT 1 AS ok FROM banners WHERE image_key = ?1 OR video_key = ?1 LIMIT 1").bind(key).first();
    if (!inUse) await bucket.delete(key);
  } catch (err) {
    console.error(JSON.stringify({ level: "warn", message: "could not delete file", error: String(err) }));
  }
}

bannerRoutes.get("/", async (c) => {
  const kind = c.req.query("kind");
  return c.json<Banner[]>(await listBanners(c.env.DB, kind === "banner" || kind === "launch" ? kind : undefined));
});

// Names for the "linked product" list. Drafts are included: a launch is announced before it is published.
bannerRoutes.get("/product-options", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, name FROM products ORDER BY name LIMIT 500").all<{ id: number; name: string }>();
  return c.json(results);
});

bannerRoutes.post("/", validate("json", createBannerSchema), async (c) => {
  const input = c.req.valid("json");
  const db = c.env.DB;
  const count = (await db.prepare("SELECT COUNT(*) AS n FROM banners").first<{ n: number }>())!.n;
  const existing = await db.prepare("SELECT id FROM banners WHERE uid = ?1").bind(input.uid).first<{ id: number }>();
  if (!existing && count >= MAX_BANNERS) throw new AppError(409, "LIMIT", "Too many banners. Delete old ones first.");
  if (!existing) {
    checkKind(input.kind, input);
    await checkReferences(c, input.productId, input.imageKey, input.videoKey);
  }

  const now = Date.now();
  // ON CONFLICT: the same form saved twice returns the first banner. The audit
  // row is written only when the insert really happened.
  const [insert, , row] = await db.batch([
    db
      .prepare(
        `INSERT INTO banners (uid, kind, headline, subtext, launch_at, product_id, theme, image_key, image_alt, video_key, position, is_active, show_from, show_until, created_at, updated_at)
         VALUES (?1, ?14, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, (SELECT COALESCE(MAX(position), 0) + 1 FROM banners WHERE kind = ?14), ?10, ?11, ?12, ?13, ?13)
         ON CONFLICT (uid) DO NOTHING`,
      )
      .bind(input.uid, input.headline, input.subtext, input.launchAt, input.productId, input.theme, input.imageKey, input.imageAlt, input.videoKey, input.isActive ? 1 : 0, input.showFrom, input.showUntil, now, input.kind),
    auditIfChanged(c, "banner.created", { uid: input.uid, kind: input.kind, headline: input.headline }),
    db.prepare(`${BANNER_SELECT} WHERE b.uid = ?1`).bind(input.uid),
  ]);
  const banner = toBanner((row!.results as unknown as Parameters<typeof toBanner>[0][])[0]!);
  return c.json<Banner>(banner, insert!.meta.changes ? 201 : 200);
});

// Registered before "/:id" so "order" is not read as an id.
bannerRoutes.put("/order", validate("json", bannerOrderSchema), async (c) => {
  const { ids, kind } = c.req.valid("json");
  const db = c.env.DB;
  const { results } = await db.prepare("SELECT id FROM banners WHERE kind = ?1").bind(kind).all<{ id: number }>();
  // The list must be exactly today's banners of this kind: a banner added or deleted in another tab means "reload".
  if (new Set(ids).size !== ids.length || ids.length !== results.length || !results.every((r) => ids.includes(r.id))) throw conflict();
  await db.batch([
    db
      .prepare("UPDATE banners SET position = (SELECT CAST(key AS INTEGER) + 1 FROM json_each(?1) WHERE value = banners.id) WHERE id IN (SELECT value FROM json_each(?1)) AND kind = ?2")
      .bind(JSON.stringify(ids), kind),
    audit(c, "banner.reordered", { kind, ids }),
  ]);
  return c.json<Banner[]>(await listBanners(db, kind));
});

bannerRoutes.get("/:id", async (c) => {
  const banner = await getBanner(c.env.DB, idParam(c));
  if (!banner) throw notFound("Banner");
  return c.json<Banner>(banner);
});

bannerRoutes.put("/:id", validate("json", updateBannerSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getBanner(db, id);
  if (!before) throw notFound("Banner");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  checkKind(before.kind, input);
  await checkReferences(c, input.productId, input.imageKey, input.videoKey, before);

  const stamp = nextStamp(before.updatedAt);
  const fields = { headline: input.headline, subtext: input.subtext, launchAt: input.launchAt, productId: input.productId, theme: input.theme, imageKey: input.imageKey, imageAlt: input.imageAlt, videoKey: input.videoKey, isActive: input.isActive, showFrom: input.showFrom, showUntil: input.showUntil };
  const { id: _i, kind: _k, uid: _u, productName: _p, position: _s, updatedAt: _t, ...beforeFields } = before;
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE banners SET headline = ?1, subtext = ?2, launch_at = ?3, product_id = ?4, theme = ?5, image_key = ?6, image_alt = ?7, video_key = ?8,
           is_active = ?9, show_from = ?10, show_until = ?11, updated_at = ?12
         WHERE id = ?13 AND updated_at = ?14`,
      )
      .bind(fields.headline, fields.subtext, fields.launchAt, fields.productId, fields.theme, fields.imageKey, fields.imageAlt, fields.videoKey, fields.isActive ? 1 : 0, fields.showFrom, fields.showUntil, stamp, id, input.updatedAt),
    auditIfChanged(c, "banner.updated", { id, changes: diff(beforeFields, fields) }),
  ]);
  if (!update?.meta.changes) throw conflict();
  if (before.imageKey !== input.imageKey) await releaseFile(c, before.imageKey);
  if (before.videoKey !== input.videoKey) await releaseFile(c, before.videoKey);
  return c.json<Banner>((await getBanner(db, id))!);
});

bannerRoutes.delete("/:id", async (c) => {
  const id = idParam(c);
  const db = c.env.DB;
  const before = await getBanner(db, id);
  if (!before) throw notFound("Banner");
  const [del] = await db.batch([db.prepare("DELETE FROM banners WHERE id = ?1").bind(id), auditIfChanged(c, "banner.deleted", { id, headline: before.headline })]);
  if (del?.meta.changes) {
    await releaseFile(c, before.imageKey);
    await releaseFile(c, before.videoKey);
  }
  return c.body(null, 204);
});
