/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { whatsAppLink } from "../../shared/india";
import { formatRupees } from "../../shared/money";
import { FULFILMENT_LABEL, MAX_QTY, type Fulfilment, type Order } from "../../shared/orders";
import type { ShopSettings } from "../../shared/settings";
import { orderMessage, type LinePreview } from "../services/orders";
import { ChatIcon } from "./Layout";

export interface OrderFormValues {
  uid: string;
  qty: number;
  name: string;
  phone: string;
  note: string;
  fulfilment: Fulfilment;
}

/** Pickup or delivery, and what happens to the customer's details: shared by both order forms. */
export const OrderChoices: FC<{ fulfilment: Fulfilment }> = ({ fulfilment }) => (
  <>
    <fieldset class="field choice-radios">
      <legend>How would you like to receive it?</legend>
      {(["pickup", "delivery"] as const).map((f) => (
        <label>
          <input type="radio" name="fulfilment" value={f} checked={fulfilment === f} />
          {FULFILMENT_LABEL[f]}
        </label>
      ))}
    </fieldset>
    <p class="privacy-note">
      Your name and number are used only to confirm and deliver this order, and are never shared or used for marketing. <a href="/privacy">Privacy</a>
    </p>
  </>
);

/** Sets out that this is a request, not a sale: shown beside both order forms. */
export const RequestNote: FC = () => (
  <div class="request-note">
    <p>
      <strong>This is an order request.</strong> The shop calls or messages you to confirm stock, the final price and pickup or delivery. Your order is confirmed only then.
    </p>
    <p>No payment is taken on this website. You pay at the showroom, or on delivery.</p>
  </div>
);

export interface OrderFormProps {
  line: LinePreview;
  values: OrderFormValues;
  /** Messages by field name, plus "form" for a problem with the whole order. */
  errors: Record<string, string>;
}

export const Field: FC<{ id: string; label: string; error?: string | undefined; hint?: string | undefined; children: unknown }> = ({ id, label, error, hint, children }) => (
  <div class="field">
    <label for={id}>{label}</label>
    {children}
    {hint && !error && <small class="hint">{hint}</small>}
    {error && (
      <small class="error" id={`${id}-error`} role="alert">
        {error}
      </small>
    )}
  </div>
);

export const OrderFormPage: FC<OrderFormProps> = ({ line, values, errors }) => {
  const out = line.stock <= 0;
  const maxQty = Math.min(MAX_QTY, Math.max(1, line.stock));
  const qty = Math.min(Math.max(values.qty, 1), maxQty);
  const choice = [line.variantLabel, line.colourName].filter(Boolean).join(", ");
  return (
    <section class="page order">
      <div class="wrap narrow">
        <nav class="crumbs" aria-label="Breadcrumb">
          <a href={`/products/${line.productSlug}`}>‹ {line.productName}</a>
        </nav>
        <h1>Place your order</h1>
        <p class="lead">
          {line.productName}
          {choice ? ` · ${choice}` : ""}
        </p>
        <p class="price">
          <span class="price-now">{formatRupees(line.pricePaise)}</span>
          {line.mrpPaise > line.pricePaise && (
            <>
              {" "}
              <s class="price-mrp">{formatRupees(line.mrpPaise)}</s>
            </>
          )}
        </p>

        {out ? (
          <p class="stock stock-out">This version is out of stock right now. Message us to ask when it is back.</p>
        ) : (
          <form method="post" action="/order" class="order-form" novalidate>
            <input type="hidden" name="uid" value={values.uid} />
            <input type="hidden" name="variant" value={String(line.variantId)} />
            <input type="hidden" name="colour" value={line.colourId ? String(line.colourId) : ""} />
            {/* Honeypot: people never see or fill this, simple bots do. */}
            <div class="hp" aria-hidden="true">
              <label for="website">Website</label>
              <input id="website" name="website" tabindex={-1} autocomplete="off" />
            </div>
            {errors.form && (
              <p class="error form-error" role="alert">
                {errors.form}
              </p>
            )}
            <Field id="qty" label="Quantity" error={errors.qty ?? errors.lines}>
              <select id="qty" name="qty" data-order-qty data-unit={String(line.pricePaise)}>
                {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
                  <option value={String(n)} selected={n === qty}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <p class="order-subtotal">
              Total{" "}
              <output for="qty" data-order-total>
                {formatRupees(line.pricePaise * qty)}
              </output>
            </p>
            <Field id="name" label="Your name" error={errors.name}>
              <input id="name" name="name" value={values.name} maxlength={80} autocomplete="name" required aria-describedby={errors.name ? "name-error" : undefined} />
            </Field>
            <Field id="phone" label="Mobile number" error={errors.phone} hint="The shop calls or messages this number to confirm.">
              <input id="phone" name="phone" type="tel" inputmode="tel" value={values.phone} maxlength={20} autocomplete="tel" required aria-describedby={errors.phone ? "phone-error" : undefined} />
            </Field>
            <Field id="note" label="Note for the shop (optional)" error={errors.note}>
              <textarea id="note" name="note" rows={3} maxlength={300}>
                {values.note}
              </textarea>
            </Field>
            <OrderChoices fulfilment={values.fulfilment} />
            <RequestNote />
            <p class="actions">
              <button class="btn btn-primary" type="submit">
                Send order request on WhatsApp
              </button>
            </p>
            <p class="note">We save your request first, then open WhatsApp with the details typed in.</p>
          </form>
        )}
      </div>
    </section>
  );
};

export const OrderDonePage: FC<{ shop: ShopSettings; order: Order }> = ({ shop, order }) => {
  const href = whatsAppLink(shop.whatsappNumber, orderMessage(shop.shopName, order));
  return (
    // cart.js removes these items from the browser's cart: they have been ordered.
    <section class="page order" data-ordered={order.items.map((i) => i.variantId).join(",")}>
      <div class="wrap narrow">
        <h1>Order request #{order.number} saved</h1>
        <p class="lead">Thank you, {order.customerName}. One last step: send the request to {shop.shopName} on WhatsApp. The shop then confirms stock, the final price and {order.fulfilment === "delivery" ? "delivery" : "pickup"} with you; nothing is paid on this website.</p>
        <ul class="order-lines">
          {order.items.map((i) => (
            <li>
              <span>
                {i.qty} × {[i.productName, i.variantLabel, i.colourName].filter(Boolean).join(", ")}
              </span>
              <strong>{formatRupees(i.unitPricePaise * i.qty)}</strong>
            </li>
          ))}
          <li class="order-total">
            <span>Total</span>
            <strong>{formatRupees(order.totalPaise)}</strong>
          </li>
        </ul>
        {href ? (
          <p class="actions">
            <a class="btn btn-wa" href={href} rel="noopener" target="_blank">
              <ChatIcon />
              Send order on WhatsApp
            </a>
          </p>
        ) : (
          <p class="note">The shop's WhatsApp number is not set yet. Please call the shop and quote order #{order.number}.</p>
        )}
        <p class="note">Your order stays saved even if you do not send the message; the shop will see it and may call you on {order.customerPhone}.</p>
      </div>
    </section>
  );
};
