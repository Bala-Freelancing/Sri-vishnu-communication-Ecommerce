/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { Booking } from "../../shared/bookings";
import { whatsAppLink } from "../../shared/india";
import type { ShopSettings } from "../../shared/settings";
import { bookingMessage } from "../services/bookings";
import { ChatIcon } from "./Layout";
import { Field } from "./order-pages";

export interface BookingFormValues {
  uid: string;
  item: string;
  name: string;
  phone: string;
  note: string;
}

export const PreBookPage: FC<{ shop: ShopSettings; values: BookingFormValues; errors: Record<string, string>; launches?: string[] }> = ({ shop, values, errors, launches = [] }) => (
  <section class="page order">
    <div class="wrap narrow">
      <h1>Pre-book a launch</h1>
      <p class="lead">Waiting for a new phone, TV or appliance? Tell us what you want. {shop.shopName} calls you when it arrives and keeps one aside for you.</p>
      <ol class="steps">
        <li>Tell us the product, and the colour or storage if you know it.</li>
        <li>The shop confirms your request with you by phone or WhatsApp.</li>
        <li>When stock arrives, the shop calls you with the price and keeps one aside. You decide then; nothing is paid now.</li>
      </ol>
      <form method="post" action="/pre-book" class="order-form" novalidate>
        <input type="hidden" name="uid" value={values.uid} />
        <div class="hp" aria-hidden="true">
          <label for="website">Website</label>
          <input id="website" name="website" tabindex={-1} autocomplete="off" />
        </div>
        {errors.form && (
          <p class="error form-error" role="alert">
            {errors.form}
          </p>
        )}
        <Field id="item" label="What do you want to pre-book?" error={errors.item} hint="Brand and model, e.g. a new phone or a 1.5 ton AC. Add the colour or storage if you know it.">
          <input id="item" name="item" value={values.item} maxlength={120} required list={launches.length ? "launches" : undefined} aria-describedby={errors.item ? "item-error" : undefined} />
          {launches.length > 0 && (
            <datalist id="launches">
              {launches.map((l) => (
                <option value={l} />
              ))}
            </datalist>
          )}
        </Field>
        <Field id="name" label="Your name" error={errors.name}>
          <input id="name" name="name" value={values.name} maxlength={80} autocomplete="name" required aria-describedby={errors.name ? "name-error" : undefined} />
        </Field>
        <Field id="phone" label="Mobile number" error={errors.phone} hint="We call or message this number when the product arrives.">
          <input id="phone" name="phone" type="tel" inputmode="tel" value={values.phone} maxlength={20} autocomplete="tel" required aria-describedby={errors.phone ? "phone-error" : undefined} />
        </Field>
        <Field id="note" label="Note for the shop (optional)" error={errors.note}>
          <textarea id="note" name="note" rows={3} maxlength={300}>
            {values.note}
          </textarea>
        </Field>
        <p class="privacy-note">
          We save your name, number and request so the shop can call you about it. If you also send it on WhatsApp, it goes to the shop through WhatsApp (a Meta service). We never sell your details or use them for marketing. <a href="/privacy">Privacy</a>
        </p>
        <p class="actions">
          <button class="btn btn-primary" type="submit">
            Send pre-booking request
          </button>
        </p>
        <p class="note">No payment now. A pre-booking is a request: the shop confirms the price and date with you when stock arrives.</p>
      </form>
    </div>
  </section>
);

/** What each stage means to the customer. */
const BOOKING_STATE: Record<Booking["status"], string> = {
  new: "Received: the shop will confirm it with you",
  contacted: "Confirmed with you: we call when stock arrives",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const BookingDonePage: FC<{ shop: ShopSettings; booking: Booking }> = ({ shop, booking }) => {
  const href = whatsAppLink(shop.whatsappNumber, bookingMessage(shop.shopName, booking));
  return (
    <section class="page order">
      <div class="wrap narrow">
        <h1>Pre-booking {booking.number} saved</h1>
        <p class="lead">
          Thank you, {booking.customerName}. We have noted <strong>{booking.item}</strong> for you and will call {booking.customerPhone} when it arrives.
        </p>
        <p class="booking-status">
          <span>Status</span>
          <strong>{BOOKING_STATE[booking.status]}</strong>
        </p>
        {booking.status === "cancelled" && <p class="note">This pre-booking was cancelled{booking.cancelReason ? `: ${booking.cancelReason}` : "."}</p>}
        {href && (
          <p class="actions">
            <a class="btn btn-wa" href={href} rel="noopener" target="_blank">
              <ChatIcon />
              Also send it on WhatsApp
            </a>
          </p>
        )}
        <p class="actions">
          <a class="btn btn-plain" href="/products">
            Keep browsing
          </a>
        </p>
      </div>
    </section>
  );
};
