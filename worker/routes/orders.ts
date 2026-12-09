import { Hono } from "hono";
import { NEXT_STATUS, ORDER_STATUSES, orderStatusSchema, type Order, type OrderList, type OrderStatus } from "../../shared/orders";
import { AppError } from "../lib/errors";
import { conflict, notFound } from "../lib/db";
import { auditIfChanged, idParam, nextStamp } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { getOrder, listOrders } from "../services/orders";
import type { AppEnv } from "../types";

export const orderRoutes = new Hono<AppEnv>();
orderRoutes.use("*", requireAuth);

orderRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const status = ORDER_STATUSES.find((s) => s === c.req.query("status"));
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const [orders, counted] = await Promise.all([
    listOrders(db, { status, q: q || undefined }),
    db.prepare("SELECT status, COUNT(*) AS n FROM orders GROUP BY status").all<{ status: OrderStatus; n: number }>(),
  ]);
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const r of counted.results) counts[r.status] = r.n;
  return c.json<OrderList>({ orders, counts });
});

orderRoutes.get("/:id", async (c) => {
  const order = await getOrder(c.env.DB, idParam(c));
  if (!order) throw notFound("Order");
  return c.json<Order>(order);
});

/** Move an order along: new → confirmed → ready → completed, or cancel it with a reason. Nothing is deleted. */
orderRoutes.put("/:id/status", validate("json", orderStatusSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getOrder(db, id);
  if (!before) throw notFound("Order");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  if (!NEXT_STATUS[before.status].includes(input.status)) {
    throw new AppError(409, "BAD_TRANSITION", `A ${before.status} order cannot be marked ${input.status}.`);
  }
  const stamp = nextStamp(before.updatedAt);
  const reason = input.status === "cancelled" ? input.reason : "";
  const [update] = await db.batch([
    // status and updated_at in the WHERE: a second tab that already moved the order changes nothing here.
    db
      .prepare("UPDATE orders SET status = ?1, cancel_reason = ?2, updated_at = ?3 WHERE id = ?4 AND updated_at = ?5 AND status = ?6")
      .bind(input.status, reason, stamp, id, input.updatedAt, before.status),
    auditIfChanged(c, "order.status_changed", { orderId: id, number: before.number, from: before.status, to: input.status, reason }),
  ]);
  if (!update?.meta.changes) throw conflict();
  return c.json<Order>((await getOrder(db, id))!);
});
