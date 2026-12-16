import {
  brandSlug, SPOTLIGHT_MAX, SPOTLIGHT_FALLBACK,
  type Brand, type Category, type Colour, type ProductDetail, type ProductImage, type ProductSummary, type SpecRow, type SpotlightProduct, type Variant,
} from "../../shared/catalogue";
import { likePattern } from "../lib/db";

/** Most products one list page ever loads. The shop has about 50 to 100. */
export const LIST_LIMIT = 200;

export type SortKey = "new" | "price-low" | "price-high";

export interface ListOptions {
  categorySlug?: string | undefined;
  /** A collection page: products in any of these categories. */
  categorySlugs?: readonly string[] | undefined;
  /** Brand page: every spelling of the brand that has this slug (see brandNames). */
  brandNames?: string[] | undefined;
  /** Search words matched against name and tagline. */
  q?: string;
  /** A kind of product inside the category (see CATEGORY_TYPES). */
  type?: { words: string; without: boolean } | undefined;
  sort?: SortKey;
  limit?: number;
  /** Only the products the owner picked for New arrivals, in the owner's order. */
  newArrivals?: boolean;
}

export async function listCategories(db: D1Database): Promise<Category[]> {
  const { results } = await db.prepare("SELECT id, slug, name, blurb FROM categories ORDER BY position").all<Category>();
  return results;
}

interface SummaryRow {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  brand: string;
  category_slug: string;
  category_name: string;
}
interface VariantRow {
  id: number;
  product_id: number;
  label: string;
  mrp_paise: number;
  price_paise: number;
  stock: number;
  stock_checked?: number;
}
interface ImageRow {
  id: number;
  product_id: number;
  colour_id: number | null;
  src: string;
  alt: string;
}

/** Cheapest in-stock variant, or the cheapest overall when everything is out of stock. */
export function cheapest(variants: Pick<VariantRow, "price_paise" | "mrp_paise" | "stock">[]) {
  const inStock = variants.filter((v) => v.stock > 0);
  const pool = inStock.length ? inStock : variants;
  return pool.reduce<(typeof variants)[number] | undefined>((b, v) => (!b || v.price_paise < b.price_paise ? v : b), undefined);
}

/** Published products as list cards. Three queries however many products there are. */
export async function listProducts(db: D1Database, opts: ListOptions = {}): Promise<ProductSummary[]> {
  const where = ["p.status = 'published'"];
  const binds: unknown[] = [];
  if (opts.categorySlug) {
    where.push("c.slug = ?");
    binds.push(opts.categorySlug);
  }
  if (opts.categorySlugs) {
    where.push("c.slug IN (SELECT value FROM json_each(?))");
    binds.push(JSON.stringify(opts.categorySlugs));
  }
  if (opts.brandNames) {
    where.push("p.brand IN (SELECT value FROM json_each(?))");
    binds.push(JSON.stringify(opts.brandNames));
  }
  if (opts.newArrivals) where.push("p.new_arrival_position IS NOT NULL");
  if (opts.type) {
    where.push(`(p.name || ' ' || p.tagline) ${opts.type.without ? "NOT LIKE" : "LIKE"} ? ESCAPE '\\'`);
    binds.push(likePattern(opts.type.words));
  }
  const phrase = (opts.q ?? "").trim().replace(/\s+/g, " ");
  const words = phrase.split(" ").filter(Boolean).slice(0, 5);
  for (const w of words) {
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.tagline LIKE ? ESCAPE '\\' OR p.brand LIKE ? ESCAPE '\\')");
    binds.push(likePattern(w), likePattern(w), likePattern(w));
  }
  // Searching: best match first. The whole name, then a name that starts with the words (with or
  // without the brand), then the words as one phrase in the name, then every word somewhere in the
  // name; a match only in the tagline or brand comes last, and accessories follow the products
  // they go with ("iPhone" lists iPhones before iPhone chargers).
  const rankBinds: unknown[] = [];
  let order = opts.newArrivals ? "p.new_arrival_position, p.id" : "p.created_at DESC, p.id DESC";
  if (words.length && !opts.newArrivals) {
    const esc = (v: string) => v.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const allInName = words.map(() => "p.name LIKE ? ESCAPE '\\'").join(" AND ");
    order = `CASE
        WHEN lower(p.name) = lower(?) THEN 0
        WHEN p.name LIKE ? ESCAPE '\\' OR (p.brand || ' ' || p.name) LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' THEN 1
        WHEN p.name LIKE ? ESCAPE '\\' THEN 2
        WHEN ${allInName} THEN 3
        ELSE 4 END,
      c.slug = 'accessories', ${order}`;
    rankBinds.push(phrase, `${esc(phrase)}%`, `${esc(phrase)}%`, `% ${esc(phrase)}%`, likePattern(phrase), ...words.map(likePattern));
  }
  const { results: products } = await db
    .prepare(
      `SELECT p.id, p.slug, p.name, p.tagline, p.brand, c.slug AS category_slug, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(" AND ")}
       ORDER BY ${order} LIMIT ?`,
    )
    .bind(...binds, ...rankBinds, Math.min(opts.limit ?? LIST_LIMIT, LIST_LIMIT))
    .all<SummaryRow>();
  if (!products.length) return [];

  const ids = JSON.stringify(products.map((p) => p.id));
  const [variantRes, imageRes] = await db.batch([
    db
      .prepare("SELECT id, product_id, label, mrp_paise, price_paise, stock, stock_checked FROM product_variants WHERE is_active = 1 AND product_id IN (SELECT value FROM json_each(?1))")
      .bind(ids),
    db
      .prepare("SELECT id, product_id, colour_id, src, alt FROM product_images WHERE product_id IN (SELECT value FROM json_each(?1)) ORDER BY colour_id IS NOT NULL, position, id")
      .bind(ids),
  ]);
  const variantsBy = groupBy((variantRes!.results as unknown as VariantRow[]), (v) => v.product_id);
  const imageBy = new Map<number, ImageRow>();
  for (const img of imageRes!.results as unknown as ImageRow[]) if (!imageBy.has(img.product_id)) imageBy.set(img.product_id, img);

  const cards = products.map((p): ProductSummary => {
    const variants = variantsBy.get(p.id) ?? [];
    const best = cheapest(variants);
    const img = imageBy.get(p.id);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      categorySlug: p.category_slug,
      categoryName: p.category_name,
      brand: p.brand.trim(),
      imageSrc: img?.src ?? "",
      imageAlt: img?.alt || p.name,
      variantCount: variants.length,
      fromPricePaise: best?.price_paise ?? 0,
      fromMrpPaise: best?.mrp_paise ?? 0,
      inStock: variants.some((v) => v.stock > 0 && v.stock_checked !== 0),
      orderable: variants.some((v) => v.stock > 0),
    };
  });
  if (opts.sort === "price-low") cards.sort((a, b) => priceKey(a, 1) - priceKey(b, 1));
  if (opts.sort === "price-high") cards.sort((a, b) => priceKey(b, -1) - priceKey(a, -1));
  return cards;
}

/** The home page's New arrivals row: the owner's picks, else the newest products. */
export async function newArrivals(db: D1Database, limit: number): Promise<ProductSummary[]> {
  const picked = await listProducts(db, { newArrivals: true, limit });
  return picked.length ? picked : listProducts(db, { limit });
}

/** Products with no price yet go last whichever way the list is sorted. */
function priceKey(p: ProductSummary, direction: 1 | -1): number {
  return p.fromPricePaise === 0 ? direction * Number.MAX_SAFE_INTEGER : p.fromPricePaise;
}

function groupBy<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

interface BrandGroup extends Brand {
  /** Every spelling in the database that maps to this slug. */
  names: string[];
}

async function brandGroups(db: D1Database): Promise<BrandGroup[]> {
  const { results } = await db
    .prepare("SELECT brand, COUNT(*) AS n FROM products WHERE status = 'published' GROUP BY brand")
    .all<{ brand: string; n: number }>();
  const groups = new Map<string, BrandGroup & { best: number }>();
  for (const r of results) {
    const slug = brandSlug(r.brand);
    if (!slug) continue;
    const g = groups.get(slug);
    if (!g) groups.set(slug, { slug, name: r.brand.trim(), count: r.n, names: [r.brand], best: r.n });
    else {
      g.count += r.n;
      g.names.push(r.brand);
      // The most common spelling is the one shown.
      if (r.n > g.best) {
        g.best = r.n;
        g.name = r.brand.trim();
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Brands that have published products, biggest first. */
export async function listBrands(db: D1Database): Promise<Brand[]> {
  return (await brandGroups(db)).map(({ slug, name, count }) => ({ slug, name, count }));
}

/** The brand with this slug and every spelling of it, or null when no published product has it. */
export async function findBrand(db: D1Database, slug: string): Promise<(Brand & { names: string[] }) | null> {
  return (await brandGroups(db)).find((g) => g.slug === slug) ?? null;
}

/** Number of published products per category slug, for the category tiles. */
export async function categoryCounts(db: D1Database): Promise<Map<string, number>> {
  const { results } = await db
    .prepare("SELECT c.slug AS slug, COUNT(p.id) AS n FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.status = 'published' GROUP BY c.id")
    .all<{ slug: string; n: number }>();
  return new Map(results.map((r) => [r.slug, r.n]));
}

/** Slugs and last-change times of published products, for sitemap.xml. */
export async function publishedSlugs(db: D1Database): Promise<{ slug: string; updatedAt: number }[]> {
  const { results } = await db
    .prepare("SELECT slug, updated_at FROM products WHERE status = 'published' ORDER BY id LIMIT 5000")
    .all<{ slug: string; updated_at: number }>();
  return results.map((r) => ({ slug: r.slug, updatedAt: r.updated_at }));
}

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** One published product with everything its page needs (a single round trip). */
export async function getProductBySlug(db: D1Database, slug: string): Promise<ProductDetail | null> {
  const product = await db
    .prepare(
      `SELECT p.id, p.slug, p.name, p.brand, p.tagline, p.description, p.highlights, p.specs, p.updated_at,
              c.id AS category_id, c.slug AS category_slug, c.name AS category_name, c.blurb AS category_blurb
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.slug = ?1 AND p.status = 'published'`,
    )
    .bind(slug)
    .first<{
      id: number; slug: string; name: string; brand: string; tagline: string; description: string;
      highlights: string; specs: string; updated_at: number;
      category_id: number; category_slug: string; category_name: string; category_blurb: string;
    }>();
  if (!product) return null;

  const [variantRes, colourRes, imageRes] = await db.batch([
    db.prepare("SELECT id, label, mrp_paise, price_paise, stock, stock_checked FROM product_variants WHERE product_id = ?1 AND is_active = 1 ORDER BY position, id").bind(product.id),
    db.prepare("SELECT id, name, swatch FROM product_colours WHERE product_id = ?1 ORDER BY position, id").bind(product.id),
    db.prepare("SELECT id, colour_id, src, alt FROM product_images WHERE product_id = ?1 ORDER BY position, id").bind(product.id),
  ]);

  const variants = (variantRes!.results as unknown as VariantRow[]).map((v): Variant => ({ id: v.id, label: v.label, mrpPaise: v.mrp_paise, pricePaise: v.price_paise, stock: v.stock, stockChecked: v.stock_checked !== 0 }));
  const colours = colourRes!.results as unknown as Colour[];
  const images = (imageRes!.results as unknown as ImageRow[]).map((i): ProductImage => ({ id: i.id, colourId: i.colour_id, src: i.src, alt: i.alt }));
  const highlights = parseJson<unknown[]>(product.highlights, []).filter((h): h is string => typeof h === "string");
  const specs = parseJson<unknown[]>(product.specs, []).filter(
    (s): s is SpecRow => typeof s === "object" && s !== null && typeof (s as SpecRow).label === "string" && typeof (s as SpecRow).value === "string",
  );

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    tagline: product.tagline,
    description: product.description,
    highlights,
    specs,
    category: { id: product.category_id, slug: product.category_slug, name: product.category_name, blurb: product.category_blurb },
    variants,
    colours,
    images,
    updatedAt: product.updated_at,
  };
}

/**
 * Published products whose spotlight window is open now, earliest start first. When the owner has
 * picked none, the newest published products with a photo fill the banner instead, so the home page
 * always opens on products. Each comes with its best version (in stock first, then cheapest) and
 * main photo; one with no active version is left out.
 */
export async function spotlightProducts(db: D1Database, now: number): Promise<SpotlightProduct[]> {
  const { results } = await db
    .prepare(
      `WITH picked AS (
         SELECT id, spotlight_from AS k FROM products
          WHERE status = 'published' AND spotlight_from IS NOT NULL AND spotlight_from <= ?1
            AND (spotlight_until IS NULL OR spotlight_until > ?1)
          ORDER BY spotlight_from, id LIMIT ?2),
       newest AS (
         SELECT id, -created_at AS k FROM products p
          WHERE status = 'published' AND NOT EXISTS (SELECT 1 FROM picked)
            AND EXISTS (SELECT 1 FROM product_images WHERE product_id = p.id)
          ORDER BY created_at DESC, id DESC LIMIT ?3),
       s AS (
         SELECT p.id, p.slug, p.name, p.brand, p.tagline, p.highlights, ids.k
           FROM (SELECT * FROM picked UNION ALL SELECT * FROM newest) ids JOIN products p ON p.id = ids.id),
       v AS (
         SELECT product_id, id, price_paise, mrp_paise, stock,
                ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY stock > 0 DESC, price_paise, position, id) AS rn
           FROM product_variants WHERE is_active = 1 AND product_id IN (SELECT id FROM s))
       SELECT s.id, s.slug, s.name, s.brand, s.tagline, s.highlights, v.id AS variant_id, v.price_paise, v.mrp_paise, v.stock,
              (SELECT src FROM product_images WHERE product_id = s.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS image_src,
              (SELECT alt FROM product_images WHERE product_id = s.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS image_alt
         FROM s JOIN v ON v.product_id = s.id AND v.rn = 1
        ORDER BY s.k, s.id`,
    )
    .bind(now, SPOTLIGHT_MAX, SPOTLIGHT_FALLBACK)
    .all<{
      id: number; slug: string; name: string; brand: string; tagline: string; highlights: string; variant_id: number;
      price_paise: number; mrp_paise: number; stock: number; image_src: string | null; image_alt: string | null;
    }>();
  return results.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    brand: r.brand.trim(),
    tagline: r.tagline,
    highlights: parseJson<unknown[]>(r.highlights, []).filter((h): h is string => typeof h === "string").slice(0, 3),
    variantId: r.variant_id,
    pricePaise: r.price_paise,
    mrpPaise: r.mrp_paise,
    stock: r.stock,
    imageSrc: r.image_src ?? "",
    imageAlt: r.image_alt || r.name,
  }));
}
