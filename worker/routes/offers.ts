import { Hono } from "hono";
import { createOfferSchema, OFFER_MAX, updateOfferSchema, type DailyOffer } from "../../shared/offers";
import { releaseUnused } from "../lib/media";
import { AppError } from "../lib/errors";
import { conflict, diff, notFound } from "../lib/db";
import { auditIfChanged, idParam, nextStamp, type Ctx } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { mediaBucket } from "./media";
import { getOffer, getOfferByUid, listOffers } from "../services/offers";
import type { AppEnv } from "../types";

/** The daily offer pop-up on the store: offers planned ahead with dates, edited by the owner. */
export const offerRoutes = new Hono<AppEnv>();
offerRoutes.use("*", requireAuth);

/** A new picture must really be in storage, so the card never shows a broken image. */
async function checkPicture(c: Ctx, imageKey: string, current = "") {
  if (imageKey !== "" && imageKey !== current && !(await mediaBucket(c).head(imageKey))) {
    throw new AppError(400, "VALIDATION", "Upload the picture again", { fields: { imageKey: ["Upload the picture again"] } });
  }
}

offerRoutes.get("/", async (c) => c.json<DailyOffer[]>(await listOffers(c.env.DB)));

offerRoutes.post("/", validate("json", createOfferSchema), async (c) => {
  const input = c.req.valid("json");
  const db = c.env.DB;
  const existing = await getOfferByUid(db, input.uid);
  if (existing) return c.json<DailyOffer>(existing, 200);
  const count = (await db.prepare("SELECT COUNT(*) AS n FROM daily_offers").first<{ n: number }>())!.n;
  if (count >= OFFER_MAX) throw new AppError(409, "LIMIT", "Too many offers. Delete old ones first.");
  await checkPicture(c, input.imageKey);

  const now = Date.now();
  // ON CONFLICT: two saves racing on the same form still make one offer, and one audit row.
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT INTO daily_offers (uid, headline, subtext, code, image_key, image_alt, button_kind, button_label, link, is_active, show_from, show_until, created_at, updated_at, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14)
         ON CONFLICT (uid) DO NOTHING`,
      )
      .bind(input.uid, input.headline, input.subtext, input.code, input.imageKey, input.imageAlt, input.buttonKind, input.buttonLabel, input.link, input.isActive ? 1 : 0, input.showFrom, input.showUntil, now, input.sortOrder ?? 1),
    auditIfChanged(c, "offer.created", { uid: input.uid, headline: input.headline, code: input.code, sortOrder: input.sortOrder ?? 1, showFrom: input.showFrom, showUntil: input.showUntil }),
  ]);
  return c.json<DailyOffer>((await getOfferByUid(db, input.uid))!, insert!.meta.changes ? 201 : 200);
});

offerRoutes.get("/:id", async (c) => {
  const offer = await getOffer(c.env.DB, idParam(c));
  if (!offer) throw notFound("Offer");
  return c.json<DailyOffer>(offer);
});

offerRoutes.put("/:id", validate("json", updateOfferSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getOffer(db, id);
  if (!before) throw notFound("Offer");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  await checkPicture(c, input.imageKey, before.imageKey);

  const fields = {
    headline: input.headline, subtext: input.subtext, code: input.code, imageKey: input.imageKey, imageAlt: input.imageAlt, buttonKind: input.buttonKind,
    buttonLabel: input.buttonLabel, link: input.link, isActive: input.isActive, sortOrder: input.sortOrder ?? before.sortOrder, showFrom: input.showFrom, showUntil: input.showUntil,
  };
  const { id: _i, uid: _u, updatedAt: _t, ...beforeFields } = before;
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE daily_offers SET headline = ?1, subtext = ?2, code = ?3, image_key = ?4, image_alt = ?5, button_kind = ?6, button_label = ?7, link = ?8,
           is_active = ?9, show_from = ?10, show_until = ?11, updated_at = ?12, sort_order = ?15
         WHERE id = ?13 AND updated_at = ?14`,
      )
      .bind(fields.headline, fields.subtext, fields.code, fields.imageKey, fields.imageAlt, fields.buttonKind, fields.buttonLabel, fields.link, fields.isActive ? 1 : 0, fields.showFrom, fields.showUntil, nextStamp(before.updatedAt), id, input.updatedAt, fields.sortOrder),
    auditIfChanged(c, "offer.updated", { id, changes: diff(beforeFields, fields) }),
  ]);
  if (!update?.meta.changes) throw conflict();
  if (before.imageKey !== input.imageKey) await releaseUnused(c, [before.imageKey]);
  return c.json<DailyOffer>((await getOffer(db, id))!);
});

offerRoutes.delete("/:id", async (c) => {
  const id = idParam(c);
  const db = c.env.DB;
  const before = await getOffer(db, id);
  if (!before) throw notFound("Offer");
  const [del] = await db.batch([db.prepare("DELETE FROM daily_offers WHERE id = ?1").bind(id), auditIfChanged(c, "offer.deleted", { id, headline: before.headline })]);
  if (del?.meta.changes) await releaseUnused(c, [before.imageKey]);
  return c.body(null, 204);
});
