import { MAX_QTY, orderLimit, orderNumber, type Fulfilment, type Order, type OrderInput, type OrderItem, type OrderStatus, type OrderSummary } from "../../shared/orders";
import { formatRupees } from "../../shared/money";
import { AppError } from "../lib/errors";
import { randomName } from "../lib/image";
import { likePattern } from "../lib/db";

// The MRP as the store shows it (see SHOWN_MRP): an order records the MRP the customer was shown.
const SHOWN_MRP_V = "CASE WHEN v.mrp_checked = 1 THEN v.mrp_paise ELSE v.price_paise END AS mrp_paise";

/** One visitor (by IP) may place this many orders in the window; stops a form being flooded. */
export const ORDER_WINDOW_MS = 60 * 60 * 1000;
export const MAX_ORDERS_PER_WINDOW = 10;

export async function ipHash(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`order:${ip}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const invalid = (message: string, field = "lines") => new AppError(400, "VALIDATION", message, { fields: { [field]: [message] } });

interface VariantRow {
  id: number;
  label: string;
  price_paise: number;
  mrp_paise: number;
  stock: number;
  stock_checked: number;
  product_id: number;
  product_name: string;
}

/**
 * Saves an order. Prices, names and stock always come from the database, never from the browser.
 * Returns the order's token and whether it was just created (false: the same uid was already saved).
 */
export async function createOrder(db: D1Database, input: OrderInput, uid: string, ipDigest: string, now: number): Promise<{ token: string; created: boolean }> {
  const existing = await db.prepare("SELECT token FROM orders WHERE uid = ?1").bind(uid).first<{ token: string }>();
  if (existing) return { token: existing.token, created: false };

  const recent = await db.prepare("SELECT COUNT(*) AS n FROM orders WHERE ip_hash = ?1 AND created_at > ?2").bind(ipDigest, now - ORDER_WINDOW_MS).first<{ n: number }>();
  if (recent && recent.n >= MAX_ORDERS_PER_WINDOW) {
    throw new AppError(429, "TOO_MANY_ORDERS", "You have sent several orders recently. Please call or message the shop instead.");
  }

  // The same version twice becomes one line; colours are checked per line.
  const merged = new Map<string, { variantId: number; colourId: number | null; qty: number }>();
  for (const l of input.lines) {
    const key = `${l.variantId}:${l.colourId ?? 0}`;
    const line = merged.get(key);
    if (line) line.qty += l.qty;
    else merged.set(key, { ...l });
  }
  const lines = [...merged.values()];

  const variantIds = [...new Set(lines.map((l) => l.variantId))];
  const colourIds = [...new Set(lines.flatMap((l) => (l.colourId === null ? [] : [l.colourId])))];
  const [variantResult, colourResult] = await db.batch([
    db
      .prepare(
        `SELECT v.id, v.label, v.price_paise, ${SHOWN_MRP_V}, v.stock, v.stock_checked, p.id AS product_id, p.name AS product_name
           FROM product_variants v JOIN products p ON p.id = v.product_id
          WHERE v.id IN (SELECT value FROM json_each(?1)) AND v.is_active = 1 AND p.status = 'published'`,
      )
      .bind(JSON.stringify(variantIds)),
    db.prepare("SELECT id, product_id, name FROM product_colours WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(colourIds)),
  ]);
  const variants = new Map((variantResult!.results as unknown as VariantRow[]).map((v) => [v.id, v]));
  const colours = new Map((colourResult!.results as unknown as { id: number; product_id: number; name: string }[]).map((c) => [c.id, c]));

  const items: OrderItem[] = [];
  const wanted = new Map<number, number>();
  for (const l of lines) {
    const v = variants.get(l.variantId);
    if (!v) throw invalid("One of the items is no longer available. Go back and choose again.");
    const colour = l.colourId === null ? null : colours.get(l.colourId);
    if (l.colourId !== null && (!colour || colour.product_id !== v.product_id)) throw invalid("That colour is not available. Go back and choose again.");
    wanted.set(v.id, (wanted.get(v.id) ?? 0) + l.qty);
    const limit = orderLimit(v.stock, v.stock_checked === 1);
    if (wanted.get(v.id)! > limit) {
      throw invalid(
        limit === 0
          ? `${v.product_name}, ${v.label} is out of stock.`
          : limit < MAX_QTY || v.stock_checked === 1
            ? `Only ${limit} left of ${v.product_name}, ${v.label}.`
            : `You can ask for up to ${MAX_QTY} of ${v.product_name}, ${v.label} here. Message the shop for more.`,
      );
    }
    items.push({
      variantId: v.id,
      productId: v.product_id,
      productName: v.product_name,
      variantLabel: v.label,
      colourName: colour?.name ?? "",
      qty: l.qty,
      unitPricePaise: v.price_paise,
      mrpPaise: v.mrp_paise,
    });
  }
  const total = items.reduce((sum, i) => sum + i.unitPricePaise * i.qty, 0);
  const token = randomName();

  await db.batch([
    db
      .prepare(
        `INSERT INTO orders (uid, token, customer_name, customer_phone, note, fulfilment, total_paise, ip_hash, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?9, ?6, ?7, ?8, ?8) ON CONFLICT (uid) DO NOTHING`,
      )
      .bind(uid, token, input.name, input.phone, input.note, total, ipDigest, now, input.fulfilment),
    // Only when the order above was really inserted: a retry that lost the race adds no lines.
    db
      .prepare(
        `INSERT INTO order_items (order_id, variant_id, product_id, product_name, variant_label, colour_name, qty, unit_price_paise, mrp_paise)
         SELECT (SELECT id FROM orders WHERE uid = ?1), json_extract(value, '$.variantId'), json_extract(value, '$.productId'), json_extract(value, '$.productName'),
                json_extract(value, '$.variantLabel'), json_extract(value, '$.colourName'), json_extract(value, '$.qty'),
                json_extract(value, '$.unitPricePaise'), json_extract(value, '$.mrpPaise')
           FROM json_each(?2) WHERE changes() > 0`,
      )
      .bind(uid, JSON.stringify(items)),
    // No customer details in the audit log.
    db
      .prepare(
        `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
         SELECT ?1, NULL, 'order.created', NULL, NULL, ?2 WHERE changes() > 0`,
      )
      .bind(now, JSON.stringify({ uid, total, items: items.length })),
  ]);
  const saved = await db.prepare("SELECT token FROM orders WHERE uid = ?1").bind(uid).first<{ token: string }>();
  return { token: saved!.token, created: saved!.token === token };
}

interface OrderRow {
  id: number;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  note: string;
  fulfilment: Fulfilment;
  cancel_reason: string;
  total_paise: number;
  created_at: number;
  updated_at: number;
  first_item: string | null;
  item_count: number;
}

const ORDER_SELECT = `SELECT o.id, o.status, o.customer_name, o.customer_phone, o.note, o.fulfilment, o.cancel_reason, o.total_paise, o.created_at, o.updated_at,
  (SELECT product_name || ', ' || variant_label FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) AS first_item,
  (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count
  FROM orders o`;

const toSummary = (r: OrderRow): OrderSummary => ({
  id: r.id,
  number: orderNumber(r.id),
  status: r.status,
  customerName: r.customer_name,
  customerPhone: r.customer_phone,
  fulfilment: r.fulfilment,
  totalPaise: r.total_paise,
  firstItem: r.first_item ?? "",
  itemCount: r.item_count,
  createdAt: r.created_at,
});

async function itemsOf(db: D1Database, orderId: number): Promise<OrderItem[]> {
  const { results } = await db
    .prepare("SELECT variant_id, product_id, product_name, variant_label, colour_name, qty, unit_price_paise, mrp_paise FROM order_items WHERE order_id = ?1 ORDER BY id")
    .bind(orderId)
    .all<{ variant_id: number; product_id: number; product_name: string; variant_label: string; colour_name: string; qty: number; unit_price_paise: number; mrp_paise: number }>();
  return results.map((r) => ({
    variantId: r.variant_id,
    productId: r.product_id,
    productName: r.product_name,
    variantLabel: r.variant_label,
    colourName: r.colour_name,
    qty: r.qty,
    unitPricePaise: r.unit_price_paise,
    mrpPaise: r.mrp_paise,
  }));
}

async function withItems(db: D1Database, row: OrderRow | null): Promise<Order | null> {
  if (!row) return null;
  return { ...toSummary(row), note: row.note, cancelReason: row.cancel_reason, updatedAt: row.updated_at, items: await itemsOf(db, row.id) };
}

export const getOrder = async (db: D1Database, id: number) => withItems(db, await db.prepare(`${ORDER_SELECT} WHERE o.id = ?1`).bind(id).first<OrderRow>());
export const getOrderByToken = async (db: D1Database, token: string) => withItems(db, await db.prepare(`${ORDER_SELECT} WHERE o.token = ?1`).bind(token).first<OrderRow>());

export async function listOrders(db: D1Database, f: { status?: OrderStatus | undefined; q?: string | undefined }): Promise<OrderSummary[]> {
  const where: string[] = [];
  const binds: (string | number)[] = [];
  if (f.status) where.push(`o.status = ?${binds.push(f.status)}`);
  if (f.q) {
    const like = `?${binds.push(likePattern(f.q))}`;
    const digits = /^\d{1,7}$/.test(f.q) ? `OR o.id = ?${binds.push(Number(f.q) - 1000)}` : "";
    where.push(`(o.customer_name LIKE ${like} ESCAPE '\\' OR o.customer_phone LIKE ${like} ESCAPE '\\' ${digits})`);
  }
  const sql = `${ORDER_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY o.created_at DESC, o.id DESC LIMIT 200`;
  const { results } = await db.prepare(sql).bind(...binds).all<OrderRow>();
  return results.map(toSummary);
}

/** The text the customer sends to the shop on WhatsApp. Built from the saved order, so it is always the same. */
export function orderMessage(shopName: string, order: Order): string {
  const lines = order.items.map((i) => {
    const what = [i.productName, i.variantLabel, i.colourName].filter(Boolean).join(", ");
    return `${i.qty} x ${what} - ${formatRupees(i.unitPricePaise * i.qty)}`;
  });
  return [
    `Hi ${shopName}, I'd like to order (Order #${order.number}):`,
    ...lines,
    `Total: ${formatRupees(order.totalPaise)}`,
    `Name: ${order.customerName}`,
    order.fulfilment === "delivery" ? "I'd like it delivered: please confirm the area and any charge." : "I'll pick it up from the showroom.",
    ...(order.note ? [`Note: ${order.note}`] : []),
  ].join("\n");
}

export interface LinePreview {
  variantId: number;
  colourId: number | null;
  productName: string;
  productSlug: string;
  variantLabel: string;
  colourName: string;
  pricePaise: number;
  mrpPaise: number;
  stock: number;
  /** How many may be asked for (see orderLimit). */
  limit: number;
  stockChecked: boolean;
}

/** What the order form shows for the item chosen on the product page; null when it isn't on sale. */
export async function previewLine(db: D1Database, variantId: number, colourId: number | null): Promise<LinePreview | null> {
  const row = await db
    .prepare(
      `SELECT v.id, v.label, v.price_paise, ${SHOWN_MRP_V}, v.stock, v.stock_checked, p.id AS product_id, p.name, p.slug
         FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE v.id = ?1 AND v.is_active = 1 AND p.status = 'published'`,
    )
    .bind(variantId)
    .first<{ id: number; label: string; price_paise: number; mrp_paise: number; stock: number; stock_checked: number; product_id: number; name: string; slug: string }>();
  if (!row) return null;
  let colourName = "";
  let colour: number | null = null;
  if (colourId !== null) {
    const c = await db.prepare("SELECT id, name FROM product_colours WHERE id = ?1 AND product_id = ?2").bind(colourId, row.product_id).first<{ id: number; name: string }>();
    if (c) ({ id: colour, name: colourName } = c);
  }
  return {
    variantId: row.id,
    colourId: colour,
    productName: row.name,
    productSlug: row.slug,
    variantLabel: row.label,
    colourName,
    pricePaise: row.price_paise,
    mrpPaise: row.mrp_paise,
    stock: row.stock,
    limit: orderLimit(row.stock, row.stock_checked === 1),
    stockChecked: row.stock_checked === 1,
  };
}
