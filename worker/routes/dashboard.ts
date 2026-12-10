import { Hono } from "hono";
import type { Dashboard, DashboardDay, Tally } from "../../shared/home";
import { istDate, istDayStart } from "../../shared/ist";
import { LOW_STOCK } from "../../shared/stock";
import { requireAuth } from "../middleware";
import { activeBanners } from "../services/banners";
import { spotlightProducts } from "../services/catalogue";
import type { AppEnv } from "../types";

/** The admin dashboard: orders, top products and the state of the store, in one request. */
export const dashboardRoutes = new Hono<AppEnv>();
dashboardRoutes.use("*", requireAuth);

const DAY_MS = 86_400_000;
const DAYS = 30;
const IST_OFFSET_MS = 330 * 60_000;

dashboardRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const now = Date.now();
  const today = istDayStart(now);
  const weekStart = today - 6 * DAY_MS;
  const monthStart = today - (DAYS - 1) * DAY_MS;

  const [tallies, days, top, health, spotlight, promos] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) FILTER (WHERE created_at >= ?1) AS today_n, COALESCE(SUM(total_paise) FILTER (WHERE created_at >= ?1), 0) AS today_v,
                COUNT(*) FILTER (WHERE created_at >= ?2) AS week_n, COALESCE(SUM(total_paise) FILTER (WHERE created_at >= ?2), 0) AS week_v,
                COUNT(*) AS month_n, COALESCE(SUM(total_paise), 0) AS month_v
           FROM orders WHERE created_at >= ?3 AND status <> 'cancelled'`,
      )
      .bind(today, weekStart, monthStart)
      .first<Record<"today_n" | "today_v" | "week_n" | "week_v" | "month_n" | "month_v", number>>(),
    // India day of each order: shift UTC by +05:30 before cutting to the date.
    db
      .prepare(
        `SELECT strftime('%Y-%m-%d', (created_at + ?2) / 1000, 'unixepoch') AS day, COUNT(*) AS orders, SUM(total_paise) AS value
           FROM orders WHERE created_at >= ?1 AND status <> 'cancelled' GROUP BY day`,
      )
      .bind(monthStart, IST_OFFSET_MS)
      .all<{ day: string; orders: number; value: number }>(),
    db
      .prepare(
        `SELECT i.product_id, MAX(i.product_name) AS name, SUM(i.qty) AS qty, SUM(i.qty * i.unit_price_paise) AS value
           FROM order_items i JOIN orders o ON o.id = i.order_id
          WHERE o.created_at >= ?1 AND o.status <> 'cancelled'
          GROUP BY i.product_id ORDER BY qty DESC, value DESC LIMIT 5`,
      )
      .bind(monthStart)
      .all<{ product_id: number; name: string; qty: number; value: number }>(),
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM products WHERE status = 'published') AS published,
           (SELECT COUNT(*) FROM products WHERE status = 'draft') AS drafts,
           (SELECT COUNT(*) FROM products p WHERE status = 'published' AND NOT EXISTS (SELECT 1 FROM product_images WHERE product_id = p.id)) AS no_photo,
           (SELECT COUNT(*) FROM products p WHERE status = 'published' AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = p.id AND is_active = 1)) AS no_price,
           (SELECT COUNT(*) FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.status = 'published' AND v.is_active = 1 AND v.stock = 0) AS out_of_stock,
           (SELECT COUNT(*) FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.status = 'published' AND v.is_active = 1 AND v.stock BETWEEN 1 AND ?2) AS low_stock,
           (SELECT COUNT(*) FROM products WHERE status = 'published' AND spotlight_from IS NOT NULL AND spotlight_from <= ?1 AND (spotlight_until IS NULL OR spotlight_until > ?1)) AS banner_picked,
           (SELECT COUNT(*) FROM products WHERE status = 'published' AND new_arrival_position IS NOT NULL) AS new_arrivals`,
      )
      .bind(now, LOW_STOCK)
      .first<Record<"published" | "drafts" | "no_photo" | "no_price" | "out_of_stock" | "low_stock" | "banner_picked" | "new_arrivals", number>>(),
    spotlightProducts(db, now),
    activeBanners(db, now),
  ]);

  const t = tallies!;
  const h = health!;
  const tally = (orders: number, valuePaise: number): Tally => ({ orders, valuePaise });
  const byDay = new Map(days.results.map((d) => [d.day, d]));
  const daily: DashboardDay[] = Array.from({ length: DAYS }, (_, i) => {
    const day = istDate(monthStart + i * DAY_MS);
    const row = byDay.get(day);
    return { day, orders: row?.orders ?? 0, valuePaise: row?.value ?? 0 };
  });
  const promo = promos[0];

  return c.json<Dashboard>({
    sales: { today: tally(t.today_n, t.today_v), week: tally(t.week_n, t.week_v), month: tally(t.month_n, t.month_v) },
    daily,
    topProducts: top.results.map((r) => ({ productId: r.product_id, name: r.name, qty: r.qty, valuePaise: r.value })),
    health: {
      published: h.published,
      drafts: h.drafts,
      noPhoto: h.no_photo,
      noPrice: h.no_price,
      outOfStock: h.out_of_stock,
      lowStock: h.low_stock,
      banner: { picked: h.banner_picked > 0, names: spotlight.map((s) => s.name) },
      newArrivals: { picked: h.new_arrivals > 0, count: h.new_arrivals },
      promo: promo ? { kind: promo.kind, headline: promo.headline } : null,
    },
  });
});
