import { Hono } from "hono";
import { BOOKING_NEXT, BOOKING_STATUSES, bookingStatusSchema, type Booking, type BookingList, type BookingStatus } from "../../shared/bookings";
import { AppError } from "../lib/errors";
import { conflict, notFound } from "../lib/db";
import { auditIfChanged, idParam, nextStamp } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { getBooking, listBookings } from "../services/bookings";
import type { AppEnv } from "../types";

export const bookingRoutes = new Hono<AppEnv>();
bookingRoutes.use("*", requireAuth);

bookingRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const status = BOOKING_STATUSES.find((s) => s === c.req.query("status"));
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const [bookings, counted] = await Promise.all([
    listBookings(db, { status, q: q || undefined }),
    db.prepare("SELECT status, COUNT(*) AS n FROM bookings GROUP BY status").all<{ status: BookingStatus; n: number }>(),
  ]);
  const counts = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
  for (const r of counted.results) counts[r.status] = r.n;
  return c.json<BookingList>({ bookings, counts });
});

bookingRoutes.get("/:id", async (c) => {
  const booking = await getBooking(c.env.DB, idParam(c));
  if (!booking) throw notFound("Booking");
  return c.json<Booking>(booking);
});

/** Move a booking along: new → contacted → completed, or cancel it with a reason. Nothing is deleted. */
bookingRoutes.put("/:id/status", validate("json", bookingStatusSchema), async (c) => {
  const id = idParam(c);
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getBooking(db, id);
  if (!before) throw notFound("Booking");
  if (before.updatedAt !== input.updatedAt) throw conflict();
  if (!BOOKING_NEXT[before.status].includes(input.status)) {
    throw new AppError(409, "BAD_TRANSITION", `A ${before.status} booking cannot be marked ${input.status}.`);
  }
  const stamp = nextStamp(before.updatedAt);
  const reason = input.status === "cancelled" ? input.reason : "";
  const [update] = await db.batch([
    // status and updated_at in the WHERE: a second tab that already moved the booking changes nothing here.
    db
      .prepare("UPDATE bookings SET status = ?1, cancel_reason = ?2, updated_at = ?3 WHERE id = ?4 AND updated_at = ?5 AND status = ?6")
      .bind(input.status, reason, stamp, id, input.updatedAt, before.status),
    auditIfChanged(c, "booking.status_changed", { bookingId: id, number: before.number, from: before.status, to: input.status, reason }),
  ]);
  if (!update?.meta.changes) throw conflict();
  return c.json<Booking>((await getBooking(db, id))!);
});
