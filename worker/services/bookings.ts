import { bookingNumber, type Booking, type BookingInput, type BookingStatus, type BookingSummary } from "../../shared/bookings";
import { AppError } from "../lib/errors";
import { likePattern } from "../lib/db";
import { randomName } from "../lib/image";

/** One visitor (by IP) may send this many pre-bookings in the window; stops the form being flooded. */
export const BOOKING_WINDOW_MS = 60 * 60 * 1000;
export const MAX_BOOKINGS_PER_WINDOW = 5;

/**
 * Saves a pre-booking. Nothing here comes from the browser except what the customer typed:
 * no prices, no stock. Returns the booking's token and whether it was just created
 * (false: the same uid was already saved).
 */
export async function createBooking(db: D1Database, input: BookingInput, uid: string, ipDigest: string, now: number): Promise<{ token: string; created: boolean }> {
  const existing = await db.prepare("SELECT token FROM bookings WHERE uid = ?1").bind(uid).first<{ token: string }>();
  if (existing) return { token: existing.token, created: false };

  const recent = await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE ip_hash = ?1 AND created_at > ?2").bind(ipDigest, now - BOOKING_WINDOW_MS).first<{ n: number }>();
  if (recent && recent.n >= MAX_BOOKINGS_PER_WINDOW) {
    throw new AppError(429, "TOO_MANY_BOOKINGS", "You have sent several pre-bookings recently. Please call or message the shop instead.");
  }

  const token = randomName();
  await db.batch([
    db
      .prepare(
        `INSERT INTO bookings (uid, token, item, customer_name, customer_phone, note, ip_hash, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) ON CONFLICT (uid) DO NOTHING`,
      )
      .bind(uid, token, input.item, input.name, input.phone, input.note, ipDigest, now),
    // No customer details in the audit log; only when the booking above was really inserted.
    db
      .prepare(
        `INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
         SELECT ?1, NULL, 'booking.created', NULL, NULL, ?2 WHERE changes() > 0`,
      )
      .bind(now, JSON.stringify({ uid })),
  ]);
  const saved = await db.prepare("SELECT token FROM bookings WHERE uid = ?1").bind(uid).first<{ token: string }>();
  return { token: saved!.token, created: saved!.token === token };
}

interface BookingRow {
  id: number;
  status: BookingStatus;
  item: string;
  customer_name: string;
  customer_phone: string;
  note: string;
  cancel_reason: string;
  created_at: number;
  updated_at: number;
}

const SELECT = "SELECT id, status, item, customer_name, customer_phone, note, cancel_reason, created_at, updated_at FROM bookings";

const toSummary = (r: BookingRow): BookingSummary => ({
  id: r.id,
  number: bookingNumber(r.id),
  status: r.status,
  item: r.item,
  customerName: r.customer_name,
  customerPhone: r.customer_phone,
  createdAt: r.created_at,
});

const toBooking = (r: BookingRow): Booking => ({ ...toSummary(r), note: r.note, cancelReason: r.cancel_reason, updatedAt: r.updated_at });

export async function getBooking(db: D1Database, id: number): Promise<Booking | null> {
  const row = await db.prepare(`${SELECT} WHERE id = ?1`).bind(id).first<BookingRow>();
  return row ? toBooking(row) : null;
}

export async function getBookingByToken(db: D1Database, token: string): Promise<Booking | null> {
  const row = await db.prepare(`${SELECT} WHERE token = ?1`).bind(token).first<BookingRow>();
  return row ? toBooking(row) : null;
}

export async function listBookings(db: D1Database, f: { status?: BookingStatus | undefined; q?: string | undefined }): Promise<BookingSummary[]> {
  const where: string[] = [];
  const binds: (string | number)[] = [];
  if (f.status) where.push(`status = ?${binds.push(f.status)}`);
  if (f.q) {
    const like = `?${binds.push(likePattern(f.q))}`;
    where.push(`(customer_name LIKE ${like} ESCAPE '\\' OR customer_phone LIKE ${like} ESCAPE '\\' OR item LIKE ${like} ESCAPE '\\')`);
  }
  const sql = `${SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, id DESC LIMIT 200`;
  const { results } = await db.prepare(sql).bind(...binds).all<BookingRow>();
  return results.map(toSummary);
}

/** The text the customer can send to the shop on WhatsApp. Built from the saved booking. */
export function bookingMessage(shopName: string, b: Booking): string {
  return [`Hi ${shopName}, I'd like to pre-book (Booking ${b.number}):`, b.item, `Name: ${b.customerName}`, ...(b.note ? [`Note: ${b.note}`] : [])].join("\n");
}
