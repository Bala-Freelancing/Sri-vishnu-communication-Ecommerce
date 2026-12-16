import { Hono } from "hono";
import { createHeroSchema, HERO_MAX, heroOrderSchema, heroProblems, updateHeroSchema, type HeroKind, type HeroSlide } from "../../shared/hero";
import { releaseUnused } from "../lib/media";
import { AppError } from "../lib/errors";
import { conflict, diff, notFound } from "../lib/db";
import { audit, auditIfChanged, idParam, nextStamp, type Ctx } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { mediaBucket } from "./media";
import { getHeroSlide, HERO_SELECT, listHeroSlides, toHeroSlide } from "../services/hero";
import type { AppEnv } from "../types";

/** The top banner on the home page: picture slides and product slides, in the owner's order. */
export const heroRoutes = new Hono<AppEnv>();
heroRoutes.use("*", requireAuth);

const invalid = (fields: Record<string, string[]>) => new AppError(400, "VALIDATION", Object.values(fields)[0]![0]!, { fields });

/** The slide is complete for its kind, its product exists and its new pictures were really uploaded. */
async function check(c: Ctx, kind: HeroKind, input: { productId: number | null; imageKey: string; imageTallKey: string; link: string }, current = { imageKey: "", imageTallKey: "" }) {
  const problems = heroProblems(kind, input);
  if (Object.keys(problems).length) throw invalid(problems);
  if (input.productId !== null && !(await c.env.DB.prepare("SELECT 1 AS ok FROM products WHERE id = ?1").bind(input.productId).first())) {
    throw invalid({ productId: ["Choose a product from the list"] });
  }
  for (const field of ["imageKey", "imageTallKey"] as const) {
    const key = input[field];
    if (key !== "" && key !== current[field] && !(await mediaBucket(c).head(key))) throw invalid({ [field]: ["Upload the picture again"] });
  }
}

heroRoutes.get("/", async (c) => c.json<HeroSlide[]>(await listHeroSlides(c.env.DB)));

heroRoutes.post("/", validate("json", createHeroSchema), async (c) => {
  const input = c.req.valid("json");
  const db = c.env.DB;
  const existing = await db.prepare("SELECT id FROM hero_slides WHERE uid = ?1").bind(input.uid).first<{ id: number }>();
  if (!existing) {
    const count = (await db.prepare("SELECT COUNT(*) AS n FROM hero_slides").first<{ n: number }>())!.n;
    if (count >= HERO_MAX) throw new AppError(409, "LIMIT", "Too many banners. Delete old ones first.");
    await check(c, input.kind, input);
  }

  const now = Date.now();
  // ON CONFLICT: the same form saved twice returns the first slide; the audit row only follows a real insert.
  const [insert, , row] = await db.batch([
    db
      .prepare(
        `INSERT INTO hero_slides (uid, kind, product_id, image_key, image_tall_key, image_alt, headline, subtext, button_label, link,
                                  position, is_active, show_from, show_until, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, (SELECT COALESCE(MAX(position), 0) + 1 FROM hero_slides), ?11, ?12, ?13, ?14, ?14)
         ON CONFLICT (uid) DO NOTHING`,
      )
      .bind(input.uid, input.kind, input.productId, input.imageKey, input.imageTallKey, input.imageAlt, input.headline, input.subtext, input.buttonLabel, input.link, input.isActive ? 1 : 0, input.showFrom, input.showUntil, now),
    auditIfChanged(c, "hero.created", { uid: input.uid, kind: input.kind, productId: input.productId, headline: input.headline }),
    db.prepare(`${HERO_SELECT} WHERE h.uid = ?1`).bind(input.uid),
  ]);
  const slide = toHeroSlide((row!.results as unknown as Parameters<typeof toHeroSlide>[0][])[0]!);
  return c.json<HeroSlide>(slide, insert!.meta.changes ? 201 : 200);
});

// Registered before "/:id" so "order" is not read as an id.
heroRoutes.put("/order", validate("json", heroOrderSchema), async (c) => {
  const { ids } = c.req.valid("json");
  const db = c.env.DB;
  const { results } = await db.prepare("SELECT id FROM hero_slides").all<{ id: number }>();
  // The list must be exactly today's slides: one added or deleted in another tab means "reload".
  if (new Set(ids).size !== ids.length || ids.length !== results.length || !results.every((r) => ids.includes(r.id))) throw conflict();
  await db.batch([
    db.prepare("UPDATE hero_slides SET position = (SELECT CAST(key AS INTEGER) + 1 FROM json_each(?1) WHERE value = hero_slides.id) WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(ids)),
    audit(c, "hero.reordered", { ids }),
  ]);
  return c.json<HeroSlide[]>(await listHeroSlides(db));
});

heroRoutes.get("/:id", async (c) => {
  const slide = await getHeroSlide(c.env.DB, idParam(c));
  if (!slide) throw notFound("Banner");
  return c.json<HeroSlide>(slide);
});

heroRoutes.put("/:id", validate("json", updateHeroSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getHeroSlide(db, id);
  if (!before) throw notFound("Banner");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  await check(c, before.kind, input, before);

  const stamp = nextStamp(before.updatedAt);
  const fields = {
    productId: input.productId, imageKey: input.imageKey, imageTallKey: input.imageTallKey, imageAlt: input.imageAlt, headline: input.headline,
    subtext: input.subtext, buttonLabel: input.buttonLabel, link: input.link, isActive: input.isActive, showFrom: input.showFrom, showUntil: input.showUntil,
  };
  const beforeFields = {
    productId: before.productId, imageKey: before.imageKey, imageTallKey: before.imageTallKey, imageAlt: before.imageAlt, headline: before.headline,
    subtext: before.subtext, buttonLabel: before.buttonLabel, link: before.link, isActive: before.isActive, showFrom: before.showFrom, showUntil: before.showUntil,
  };
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE hero_slides SET product_id = ?1, image_key = ?2, image_tall_key = ?3, image_alt = ?4, headline = ?5, subtext = ?6, button_label = ?7,
           link = ?8, is_active = ?9, show_from = ?10, show_until = ?11, updated_at = ?12
         WHERE id = ?13 AND updated_at = ?14`,
      )
      .bind(fields.productId, fields.imageKey, fields.imageTallKey, fields.imageAlt, fields.headline, fields.subtext, fields.buttonLabel, fields.link, fields.isActive ? 1 : 0, fields.showFrom, fields.showUntil, stamp, id, input.updatedAt),
    auditIfChanged(c, "hero.updated", { id, changes: diff(beforeFields, fields) }),
  ]);
  if (!update?.meta.changes) throw conflict();
  await releaseUnused(c, [before.imageKey, before.imageTallKey].filter((k) => k !== input.imageKey && k !== input.imageTallKey));
  return c.json<HeroSlide>((await getHeroSlide(db, id))!);
});

heroRoutes.delete("/:id", async (c) => {
  const id = idParam(c);
  const db = c.env.DB;
  const before = await getHeroSlide(db, id);
  if (!before) throw notFound("Banner");
  const [del] = await db.batch([
    db.prepare("DELETE FROM hero_slides WHERE id = ?1").bind(id),
    auditIfChanged(c, "hero.deleted", { id, kind: before.kind, productId: before.productId, headline: before.headline }),
  ]);
  if (del?.meta.changes) await releaseUnused(c, [before.imageKey, before.imageTallKey]);
  return c.body(null, 204);
});
