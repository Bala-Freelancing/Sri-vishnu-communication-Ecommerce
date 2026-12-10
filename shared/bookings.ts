// Pre-bookings for upcoming launches: types and validation shared by the store, the admin app and the Worker.
import { z } from "zod";
import { customerName, customerNote, customerPhone } from "./fields";

export const BOOKING_STATUSES = ["new", "contacted", "completed", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_LABEL: Record<BookingStatus, string> = {
  new: "New",
  contacted: "Contacted",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** The next steps the owner can take from each status. Completed and cancelled are final. */
export const BOOKING_NEXT: Record<BookingStatus, readonly ("contacted" | "completed" | "cancelled")[]> = {
  new: ["contacted", "cancelled"],
  contacted: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/** The number the customer and the owner both see, e.g. "B-2007". Kept apart from order numbers. */
export const bookingNumber = (id: number) => `B-${2000 + id}`;

export const bookingInputSchema = z.object({
  item: z.string().trim().min(1, "Tell us what you want to pre-book").max(120, "Keep this under 120 characters"),
  name: customerName,
  phone: customerPhone,
  note: customerNote,
});
export type BookingInput = z.infer<typeof bookingInputSchema>;

export interface BookingSummary {
  id: number;
  number: string;
  status: BookingStatus;
  item: string;
  customerName: string;
  customerPhone: string;
  createdAt: number;
}

export interface Booking extends BookingSummary {
  note: string;
  cancelReason: string;
  updatedAt: number;
}

export const bookingStatusSchema = z
  .object({
    status: z.enum(["contacted", "completed", "cancelled"]),
    reason: z.string().trim().max(200, "Keep the reason under 200 characters"),
    updatedAt: z.number().int(),
  })
  .refine((v) => v.status !== "cancelled" || v.reason !== "", { path: ["reason"], message: "Say why the booking is cancelled" });

export interface BookingList {
  bookings: BookingSummary[];
  /** How many bookings are in each status, whatever the filters. */
  counts: Record<BookingStatus, number>;
}
