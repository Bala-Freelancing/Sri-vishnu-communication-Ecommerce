import type { ProductKind, SpecRow } from "../../shared/catalogue";
import { IMAGE_KEY, type AdminColour, type AdminImage, type AdminProduct, type AdminVariant, type ProductRow } from "../../shared/products";
import { likePattern } from "../lib/db";

interface ProductDbRow {
  id: number;
  uid: string;
  slug: string;
  name: string;
  category_id: number;
  kind: ProductKind;
  brand: string;
  tagline: string;
  description: string;
  highlights: string;
  specs: string;
  status: "draft" | "published";
  spotlight_from: number | null;
  spotlight_until: number | null;
  created_at: number;
  updated_at: number;
}

export interface ListFilter {
  q?: string | undefined;
  categoryId?: number | undefined;
  status?: "draft" | "published" | undefined;
}

export async function listProductRows(db: D1Database, f: ListFilter): Promise<ProductRow[]> {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (f.q) {
    where.push(`p.name LIKE ?${binds.push(likePattern(f.q))} ESCAPE '\\'`);
  }
  if (f.categoryId) where.push(`p.category_id = ?${binds.push(f.categoryId)}`);
  if (f.status) where.push(`p.status = ?${binds.push(f.status)}`);
  const { results } = await db
    .prepare(
      `SELECT p.id, p.slug, p.name, p.status, p.updated_at, c.name AS category_name,
         (SELECT COUNT(*) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) AS variant_count,
         (SELECT MIN(v.price_paise) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) AS from_price,
         (SELECT COALESCE(SUM(v.stock), 0) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) AS total_stock
       FROM products p JOIN categories c ON c.id = p.category_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY p.updated_at DESC, p.id DESC LIMIT 200`,
    )
    .bind(...binds)
    .all<{ id: number; slug: string; name: string; status: "draft" | "published"; updated_at: number; category_name: string; variant_count: number; from_price: number | null; total_stock: number }>();
  return results.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    categoryName: r.category_name,
    status: r.status,
    variantCount: r.variant_count,
    fromPricePaise: r.from_price,
    totalStock: r.total_stock,
    updatedAt: r.updated_at,
  }));
}

export const VARIANTS_SQL = "SELECT id, label, mrp_paise, price_paise, stock, mrp_checked FROM product_variants WHERE product_id = ?1 AND is_active = 1 ORDER BY position, id";
export const COLOURS_SQL = "SELECT id, name, swatch FROM product_colours WHERE product_id = ?1 ORDER BY position, id";

export const toVariant = (r: { id: number; label: string; mrp_paise: number; price_paise: number; stock: number; mrp_checked?: number }): AdminVariant => ({
  id: r.id,
  label: r.label,
  mrpPaise: r.mrp_paise,
  pricePaise: r.price_paise,
  stock: r.stock,
  mrpChecked: r.mrp_checked !== 0,
});

export const IMAGES_SQL = "SELECT src, alt FROM product_images WHERE product_id = ?1 ORDER BY position, id";

/** Photos stored in the picture bucket ("/media/<key>"). Other addresses are not editable here. */
export function toImages(rows: { src: string; alt: string }[]): AdminImage[] {
  return rows.flatMap((r) => {
    const key = r.src.startsWith("/media/") ? r.src.slice(7) : "";
    return IMAGE_KEY.test(key) ? [{ key, alt: r.alt }] : [];
  });
}

export function assemble(row: ProductDbRow, variants: AdminVariant[], colours: AdminColour[], images: AdminImage[] = []): AdminProduct {
  return {
    id: row.id,
    uid: row.uid,
    slug: row.slug,
    name: row.name,
    categoryId: row.category_id,
    kind: row.kind,
    brand: row.brand,
    tagline: row.tagline,
    description: row.description,
    highlights: JSON.parse(row.highlights) as string[],
    specs: JSON.parse(row.specs) as SpecRow[],
    status: row.status,
    variants,
    colours,
    images,
    spotlightFrom: row.spotlight_from,
    spotlightUntil: row.spotlight_until,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getAdminProduct(db: D1Database, by: { id: number } | { uid: string }): Promise<AdminProduct | null> {
  const where = "id" in by ? "id = ?1" : "uid = ?1";
  const row = await db.prepare(`SELECT * FROM products WHERE ${where}`).bind("id" in by ? by.id : by.uid).first<ProductDbRow>();
  if (!row) return null;
  const [variants, colours, images] = await db.batch([db.prepare(VARIANTS_SQL).bind(row.id), db.prepare(COLOURS_SQL).bind(row.id), db.prepare(IMAGES_SQL).bind(row.id)]);
  return assemble(
    row,
    (variants!.results as Parameters<typeof toVariant>[0][]).map(toVariant),
    colours!.results as AdminColour[],
    toImages(images!.results as { src: string; alt: string }[]),
  );
}

/** What changed between two versions of the version list, for the audit log (prices and stock matter most). */
export function variantChanges(before: AdminVariant[], after: { id: number | null; label: string; mrpPaise: number; pricePaise: number; stock: number; mrpChecked?: boolean | undefined }[]) {
  const byId = new Map(before.map((v) => [v.id, v]));
  const keep = new Set(after.flatMap((v) => (v.id === null ? [] : [v.id])));
  const changed: Record<string, unknown>[] = [];
  for (const v of after) {
    const old = v.id === null ? undefined : byId.get(v.id);
    if (!old) continue;
    const fields: Record<string, [unknown, unknown]> = {};
    for (const key of ["label", "mrpPaise", "pricePaise", "stock"] as const) if (old[key] !== v[key]) fields[key] = [old[key], v[key]];
    if (v.mrpChecked !== undefined && old.mrpChecked !== v.mrpChecked) fields.mrpChecked = [old.mrpChecked, v.mrpChecked];
    if (Object.keys(fields).length) changed.push({ id: v.id, label: old.label, ...fields });
  }
  return {
    added: after.filter((v) => v.id === null).map(({ label, mrpPaise, pricePaise, stock }) => ({ label, mrpPaise, pricePaise, stock })),
    removed: before.filter((v) => !keep.has(v.id)).map(({ id, label }) => ({ id, label })),
    changed,
  };
}
