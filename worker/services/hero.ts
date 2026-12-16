import { HERO_MAX_SHOWN, type HeroKind, type HeroSlide } from "../../shared/hero";
import { SHOWN_MRP } from "./catalogue";

interface Row {
  id: number;
  uid: string;
  kind: HeroKind;
  product_id: number | null;
  product_name: string | null;
  product_status: string | null;
  image_key: string;
  image_tall_key: string;
  image_alt: string;
  headline: string;
  subtext: string;
  button_label: string;
  link: string;
  position: number;
  is_active: number;
  show_from: number | null;
  show_until: number | null;
  updated_at: number;
}

export const HERO_SELECT = `SELECT h.id, h.uid, h.kind, h.product_id, p.name AS product_name, p.status AS product_status,
  h.image_key, h.image_tall_key, h.image_alt, h.headline, h.subtext, h.button_label, h.link,
  h.position, h.is_active, h.show_from, h.show_until, h.updated_at
  FROM hero_slides h LEFT JOIN products p ON p.id = h.product_id`;

export function toHeroSlide(r: Row): HeroSlide {
  return {
    id: r.id,
    uid: r.uid,
    kind: r.kind,
    productId: r.product_id,
    productName: r.product_name,
    productPublished: r.product_status === "published",
    imageKey: r.image_key,
    imageTallKey: r.image_tall_key,
    imageAlt: r.image_alt,
    headline: r.headline,
    subtext: r.subtext,
    buttonLabel: r.button_label,
    link: r.link,
    position: r.position,
    isActive: r.is_active === 1,
    showFrom: r.show_from,
    showUntil: r.show_until,
    updatedAt: r.updated_at,
  };
}

export async function listHeroSlides(db: D1Database): Promise<HeroSlide[]> {
  const { results } = await db.prepare(`${HERO_SELECT} ORDER BY h.position, h.id LIMIT 100`).all<Row>();
  return results.map(toHeroSlide);
}

export async function getHeroSlide(db: D1Database, id: number): Promise<HeroSlide | null> {
  const row = await db.prepare(`${HERO_SELECT} WHERE h.id = ?1`).bind(id).first<Row>();
  return row ? toHeroSlide(row) : null;
}

/** What the store needs to draw one slide of the top banner. */
export type StoreHeroSlide =
  | { kind: "post"; id: number; imageKey: string; imageTallKey: string; imageAlt: string; headline: string; subtext: string; buttonLabel: string; link: string }
  | {
      kind: "product";
      id: number;
      slug: string;
      name: string;
      brand: string;
      /** The owner's own words, else the product's tagline. */
      headline: string;
      subtext: string;
      buttonLabel: string;
      pricePaise: number;
      mrpPaise: number;
      imageSrc: string;
      imageAlt: string;
    };

/**
 * Slides to show right now, in the owner's order, in one query. A product slide is left out
 * while its product is unpublished or has no active version; it shows its best version
 * (in stock first, then cheapest) and main photo.
 */
export async function liveHeroSlides(db: D1Database, now: number): Promise<StoreHeroSlide[]> {
  const { results } = await db
    .prepare(
      `WITH live AS (
         SELECT * FROM hero_slides
          WHERE is_active = 1 AND (show_from IS NULL OR show_from <= ?1) AND (show_until IS NULL OR show_until > ?1)),
       v AS (
         SELECT product_id, price_paise, ${SHOWN_MRP},
                ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY stock > 0 DESC, price_paise, position, id) AS rn
           FROM product_variants WHERE is_active = 1 AND product_id IN (SELECT product_id FROM live))
       SELECT h.id, h.kind, h.image_key, h.image_tall_key, h.image_alt, h.headline, h.subtext, h.button_label, h.link,
              p.slug, p.name, p.brand, p.tagline, v.price_paise, v.mrp_paise,
              (SELECT src FROM product_images WHERE product_id = p.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS image_src,
              (SELECT alt FROM product_images WHERE product_id = p.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS product_alt
         FROM live h
         LEFT JOIN products p ON p.id = h.product_id
         LEFT JOIN v ON v.product_id = h.product_id AND v.rn = 1
        WHERE h.kind = 'post' OR (p.status = 'published' AND v.price_paise IS NOT NULL)
        ORDER BY h.position, h.id LIMIT ?2`,
    )
    .bind(now, HERO_MAX_SHOWN)
    .all<{
      id: number; kind: HeroKind; image_key: string; image_tall_key: string; image_alt: string; headline: string; subtext: string;
      button_label: string; link: string; slug: string | null; name: string | null; brand: string | null; tagline: string | null;
      price_paise: number | null; mrp_paise: number | null; image_src: string | null; product_alt: string | null;
    }>();
  return results.map((r): StoreHeroSlide =>
    r.kind === "post"
      ? { kind: "post", id: r.id, imageKey: r.image_key, imageTallKey: r.image_tall_key, imageAlt: r.image_alt, headline: r.headline, subtext: r.subtext, buttonLabel: r.button_label, link: r.link }
      : {
          kind: "product",
          id: r.id,
          slug: r.slug!,
          name: r.name!,
          brand: r.brand!.trim(),
          headline: r.headline || r.name!,
          subtext: r.subtext || r.tagline!,
          buttonLabel: r.button_label || "View product",
          pricePaise: r.price_paise!,
          mrpPaise: r.mrp_paise!,
          imageSrc: r.image_src ?? "",
          imageAlt: r.product_alt || r.name!,
        },
  );
}
