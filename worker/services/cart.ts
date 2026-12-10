import type { CartLine, CartPreview, CartPreviewLine } from "../../shared/cart";
import { formatRupees } from "../../shared/money";

interface Row {
  id: number;
  label: string;
  price_paise: number;
  stock: number;
  product_id: number;
  name: string;
  slug: string;
  image: string | null;
}

/**
 * Prices a cart for display (two queries however many lines). A line whose item was removed
 * from sale is returned with ok = false rather than silently dropped, so the page can say so.
 * Nothing here is trusted at checkout: createOrder looks everything up again.
 */
export async function previewCart(db: D1Database, cart: CartLine[]): Promise<CartPreview> {
  const [variantRes, colourRes] = await db.batch([
    db
      .prepare(
        `SELECT v.id, v.label, v.price_paise, v.stock, p.id AS product_id, p.name, p.slug,
                (SELECT src FROM product_images WHERE product_id = p.id ORDER BY colour_id IS NOT NULL, position, id LIMIT 1) AS image
           FROM product_variants v JOIN products p ON p.id = v.product_id
          WHERE v.id IN (SELECT value FROM json_each(?1)) AND v.is_active = 1 AND p.status = 'published'`,
      )
      .bind(JSON.stringify([...new Set(cart.map((l) => l.v))])),
    db
      .prepare("SELECT id, product_id, name FROM product_colours WHERE id IN (SELECT value FROM json_each(?1))")
      .bind(JSON.stringify([...new Set(cart.flatMap((l) => (l.c === null ? [] : [l.c])))])),
  ]);
  const variants = new Map((variantRes!.results as unknown as Row[]).map((r) => [r.id, r]));
  const colours = new Map((colourRes!.results as unknown as { id: number; product_id: number; name: string }[]).map((c) => [c.id, c]));

  // Same version in two lines counts once against its stock.
  const wanted = new Map<number, number>();
  let total = 0;
  const lines = cart.map((l): CartPreviewLine => {
    const v = variants.get(l.v);
    const colour = l.c === null ? null : colours.get(l.c);
    if (!v || (l.c !== null && (!colour || colour.product_id !== v.product_id))) {
      return { variantId: l.v, colourId: l.c, qty: l.q, productName: "This item", productSlug: "", variantLabel: "", colourName: "", imageSrc: "", stock: 0, unitText: "", lineText: "", ok: false, problem: "No longer available." };
    }
    const sum = (wanted.get(v.id) ?? 0) + l.q;
    wanted.set(v.id, sum);
    const enough = sum <= v.stock;
    if (enough) total += v.price_paise * l.q;
    return {
      variantId: v.id,
      colourId: colour?.id ?? null,
      qty: l.q,
      productName: v.name,
      productSlug: v.slug,
      variantLabel: v.label,
      colourName: colour?.name ?? "",
      imageSrc: v.image ?? "",
      stock: v.stock,
      unitText: formatRupees(v.price_paise),
      lineText: formatRupees(v.price_paise * l.q),
      ok: enough,
      problem: enough ? "" : v.stock <= 0 ? "Out of stock." : `Only ${v.stock} left.`,
    };
  });
  return { lines, totalText: formatRupees(total) };
}
