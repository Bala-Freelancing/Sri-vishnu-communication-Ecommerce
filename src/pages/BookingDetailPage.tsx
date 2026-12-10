import { useState } from "react";
import { Link, useParams } from "react-router";
import { BOOKING_LABEL, BOOKING_NEXT, type Booking } from "../../shared/bookings";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatIst } from "../../shared/ist";
import { Alert, Badge, Button, Card, PageHeader, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";
import { BOOKING_TONE } from "./BookingsPage";

const ACTION: Record<"contacted" | "completed", string> = {
  contacted: "Mark customer contacted",
  completed: "Mark completed (sold or collected)",
};

export function BookingDetailPage() {
  const { id } = useParams();
  const { data: booking, error, loading, reload } = useFetch<Booking>(`/bookings/${id}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  async function move(b: Booking, status: "contacted" | "completed" | "cancelled") {
    setBusy(true);
    setMessage(null);
    try {
      await api<Booking>(`/bookings/${b.id}/status`, { method: "PUT", body: { status, reason: status === "cancelled" ? reason : "", updatedAt: b.updatedAt } });
      setCancelling(false);
      setReason("");
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && (err.code === "CONFLICT" || err.code === "BAD_TRANSITION")) reload();
    } finally {
      setBusy(false);
    }
  }

  if (error && !booking) return <Alert tone="error">{error}</Alert>;
  if (!booking) return loading ? <Spinner /> : null;

  const next = BOOKING_NEXT[booking.status];
  const forward = next.filter((s): s is "contacted" | "completed" => s !== "cancelled");
  const canCancel = next.includes("cancelled");
  const call = telHref(booking.customerPhone);
  const chat = whatsAppLink(booking.customerPhone, `Hi ${booking.customerName}, this is about your pre-booking ${booking.number} for ${booking.item}.`);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link to="/bookings" className="text-[var(--ui-blue)] hover:underline">
          ‹ All pre-bookings
        </Link>
      </p>
      <PageHeader
        title={`Pre-booking ${booking.number}`}
        subtitle={
          <>
            Sent {formatIst(booking.createdAt)} · <Badge tone={BOOKING_TONE[booking.status]}>{BOOKING_LABEL[booking.status]}</Badge>
          </>
        }
      />
      {message && <Alert tone="error">{message}</Alert>}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <h2 className="mb-2 text-base font-semibold">Wants</h2>
          <p className="text-lg">{booking.item}</p>
          {booking.note && <p className="mt-3 whitespace-pre-line text-sm text-neutral-700">“{booking.note}”</p>}
          <p className="mt-4 text-xs text-neutral-500">Written by the customer. Nothing is reserved in stock automatically.</p>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <h2 className="mb-3 text-base font-semibold">Customer</h2>
            <p className="font-medium">{booking.customerName}</p>
            <p className="text-sm tabular-nums text-neutral-600">{booking.customerPhone}</p>
            <p className="mt-3 flex flex-wrap gap-3 text-sm">
              {call && (
                <a className="text-[var(--ui-blue)] hover:underline" href={call}>
                  Call
                </a>
              )}
              {chat && (
                <a className="text-[var(--ui-blue)] hover:underline" href={chat} target="_blank" rel="noopener">
                  Message on WhatsApp
                </a>
              )}
            </p>
          </Card>

          {booking.status === "cancelled" && (
            <Card>
              <h2 className="mb-1 text-base font-semibold">Cancelled</h2>
              <p className="text-sm text-neutral-600">{booking.cancelReason}</p>
            </Card>
          )}

          {(forward.length > 0 || canCancel) && (
            <Card>
              <h2 className="mb-3 text-base font-semibold">Next step</h2>
              <div className="grid gap-2">
                {forward.map((s) => (
                  <Button key={s} type="button" loading={busy} onClick={() => void move(booking, s)}>
                    {ACTION[s]}
                  </Button>
                ))}
                {canCancel && !cancelling && (
                  <Button variant="secondary" type="button" onClick={() => setCancelling(true)}>
                    Cancel pre-booking
                  </Button>
                )}
              </div>
              {cancelling && (
                <form
                  className="mt-3 grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void move(booking, "cancelled");
                  }}
                >
                  <TextField label="Why is it cancelled?" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} hint="Kept with the booking. Bookings are never deleted." />
                  <div className="flex gap-2">
                    <Button type="submit" variant="secondary" loading={busy} disabled={reason.trim() === ""}>
                      Cancel this pre-booking
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setCancelling(false)}>
                      Keep it
                    </Button>
                  </div>
                </form>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
