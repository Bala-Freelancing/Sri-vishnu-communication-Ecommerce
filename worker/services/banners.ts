import type { Banner, BannerKind } from "../../shared/banners";
import { MAX_SHOWN } from "../../shared/banners";

interface Row {
  id: number;
  kind: BannerKind;
  uid: string;
  headline: string;
  subtext: string;
  launch_at: number | null;
  product_id: number | null;
  product_name: string | null;
  theme: "light" | "dark";
  image_key: string;
  image_alt: string;
  video_key: string;
  position: number;
  is_active: number;
  show_from: number | null;
  show_until: number | null;
  updated_at: number;
}

export const BANNER_SELECT = `SELECT b.id, b.kind, b.uid, b.headline, b.subtext, b.launch_at, b.product_id, p.name AS product_name,
  b.theme, b.image_key, b.image_alt, b.video_key, b.position, b.is_active, b.show_from, b.show_until, b.updated_at
  FROM banners b LEFT JOIN products p ON p.id = b.product_id`;

export function toBanner(r: Row): Banner {
  return {
    id: r.id,
    kind: r.kind,
    uid: r.uid,
    headline: r.headline,
    subtext: r.subtext,
    launchAt: r.launch_at,
    productId: r.product_id,
    productName: r.product_name,
    theme: r.theme,
    imageKey: r.image_key,
    imageAlt: r.image_alt,
    videoKey: r.video_key,
    position: r.position,
    isActive: r.is_active === 1,
    showFrom: r.show_from,
    showUntil: r.show_until,
    updatedAt: r.updated_at,
  };
}

export async function listBanners(db: D1Database, kind?: BannerKind): Promise<Banner[]> {
  const { results } = await db.prepare(`${BANNER_SELECT} WHERE (?1 IS NULL OR b.kind = ?1) ORDER BY b.position, b.id LIMIT 100`).bind(kind ?? null).all<Row>();
  return results.map(toBanner);
}

export async function getBanner(db: D1Database, id: number): Promise<Banner | null> {
  const row = await db.prepare(`${BANNER_SELECT} WHERE b.id = ?1`).bind(id).first<Row>();
  return row ? toBanner(row) : null;
}

/** What the store needs to draw a banner. */
export interface StoreBanner {
  id: number;
  kind: BannerKind;
  headline: string;
  subtext: string;
  launchAt: number | null;
  theme: "light" | "dark";
  imageKey: string;
  imageAlt: string;
  videoKey: string;
  /** Set only when the linked product is published. */
  productSlug: string | null;
  productName: string | null;
}

/** Banners to show right now, in the owner's order. One query, an index on (is_active, position). */
export async function activeBanners(db: D1Database, now: number): Promise<StoreBanner[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.kind, b.headline, b.subtext, b.launch_at, b.theme, b.image_key, b.image_alt, b.video_key,
              CASE WHEN p.status = 'published' THEN p.slug END AS product_slug, p.name AS product_name
       FROM banners b LEFT JOIN products p ON p.id = b.product_id
       WHERE b.is_active = 1 AND (b.show_from IS NULL OR b.show_from <= ?1) AND (b.show_until IS NULL OR b.show_until > ?1)
       ORDER BY (b.kind = 'launch') DESC, b.position, b.id LIMIT ?2`,
    )
    .bind(now, MAX_SHOWN)
    .all<{
      id: number; kind: BannerKind; headline: string; subtext: string; launch_at: number | null; theme: "light" | "dark";
      image_key: string; image_alt: string; video_key: string; product_slug: string | null; product_name: string | null;
    }>();
  return results.map((r) => ({
    id: r.id,
    kind: r.kind,
    headline: r.headline,
    subtext: r.subtext,
    launchAt: r.launch_at,
    theme: r.theme,
    imageKey: r.image_key,
    imageAlt: r.image_alt,
    videoKey: r.video_key,
    productSlug: r.product_slug,
    productName: r.product_name,
  }));
}
