import { OFFER_LIVE_MAX, type DailyOffer, type OfferButton } from "../../shared/offers";

interface Row {
  id: number;
  uid: string;
  headline: string;
  subtext: string;
  code: string;
  image_key: string;
  image_alt: string;
  button_kind: OfferButton;
  button_label: string;
  link: string;
  is_active: number;
  sort_order: number;
  show_from: number | null;
  show_until: number | null;
  updated_at: number;
}

const SELECT = `SELECT id, uid, headline, subtext, code, image_key, image_alt, button_kind, button_label, link,
  is_active, sort_order, show_from, show_until, updated_at FROM daily_offers`;

const toOffer = (r: Row): DailyOffer => ({
  id: r.id,
  uid: r.uid,
  headline: r.headline,
  subtext: r.subtext,
  code: r.code,
  imageKey: r.image_key,
  imageAlt: r.image_alt,
  buttonKind: r.button_kind,
  buttonLabel: r.button_label,
  link: r.link,
  isActive: r.is_active === 1,
  sortOrder: r.sort_order,
  showFrom: r.show_from,
  showUntil: r.show_until,
  updatedAt: r.updated_at,
});

/** Newest start first, so today's and coming offers sit at the top of the admin list. */
export async function listOffers(db: D1Database): Promise<DailyOffer[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY COALESCE(show_from, created_at) DESC, id DESC LIMIT 100`).all<Row>();
  return results.map(toOffer);
}

export async function getOffer(db: D1Database, id: number): Promise<DailyOffer | null> {
  const row = await db.prepare(`${SELECT} WHERE id = ?1`).bind(id).first<Row>();
  return row ? toOffer(row) : null;
}

export async function getOfferByUid(db: D1Database, uid: string): Promise<DailyOffer | null> {
  const row = await db.prepare(`${SELECT} WHERE uid = ?1`).bind(uid).first<Row>();
  return row ? toOffer(row) : null;
}

/**
 * The offers that pop up right now (the same rule as liveOffersOf): switched on and inside their
 * dates, in the owner's order, then the latest start (no start date counts as the oldest).
 */
export async function liveOffers(db: D1Database, now: number): Promise<DailyOffer[]> {
  const { results } = await db
    .prepare(
      `${SELECT} WHERE is_active = 1 AND (show_from IS NULL OR show_from <= ?1) AND (show_until IS NULL OR show_until > ?1)
        ORDER BY sort_order, show_from IS NULL, show_from DESC, id DESC LIMIT ?2`,
    )
    .bind(now, OFFER_LIVE_MAX)
    .all<Row>();
  return results.map(toOffer);
}
