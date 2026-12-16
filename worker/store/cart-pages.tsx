/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { CartPreview } from "../../shared/cart";
import type { Fulfilment } from "../../shared/orders";
import { Field, OrderChoices, RequestNote } from "./order-pages";

export interface CartFormValues {
  uid: string;
  name: string;
  phone: string;
  note: string;
  fulfilment: Fulfilment;
  /** The cart as JSON text, sent back with the form. */
  cart: string;
}

/**
 * The cart lives in the browser (localStorage), so a plain GET of this page cannot know it:
 * cart.js fills the list from /cart/data. When a checkout fails, the server already has the
 * cart and prints the priced lines itself, with the errors.
 */
export const CartPage: FC<{ values: CartFormValues; errors: Record<string, string>; preview: CartPreview | null }> = ({ values, errors, preview }) => (
  <section class="page cart">
    <div class="wrap">
      <h1>Your cart</h1>
      <noscript>
        <p class="lead">The cart needs JavaScript. You can still request any product with its “Request order” button, or message us on WhatsApp.</p>
      </noscript>
      <div class="cart-grid">
        <div>
          <p class="lead cart-empty" data-cart-empty hidden>
            Your cart is empty. <a href="/products">Browse products</a>
          </p>
          <p class="note" data-cart-loading hidden>
            Loading your cart…
          </p>
          <ul class="cart-lines" data-cart-lines>
            {preview?.lines.map((l) => (
              <li class={l.ok ? "cart-line" : "cart-line cart-line-bad"}>
                <span class="cart-name">
                  {l.productSlug ? <a href={`/products/${l.productSlug}`}>{l.productName}</a> : l.productName}
                  <small>{[l.variantLabel, l.colourName].filter(Boolean).join(", ")}</small>
                  {l.problem && <small class="error">{l.problem}</small>}
                </span>
                <span class="cart-qty">× {l.qty}</span>
                <strong>{l.lineText}</strong>
              </li>
            ))}
          </ul>
          <p class="cart-total" data-cart-total-row hidden={!preview}>
            <span>Estimated subtotal</span>
            <strong data-cart-total>{preview?.totalText ?? ""}</strong>
          </p>
          <p class="note">Prices include GST. The shop confirms stock and the final amount with you before you pay.</p>
          <p class="cart-continue">
            <a href="/products">‹ Continue shopping</a>
          </p>
        </div>

        <form method="post" action="/order" class="order-form cart-form" data-cart-form novalidate>
          <h2>Your details</h2>
          <input type="hidden" name="uid" value={values.uid} />
          <input type="hidden" name="cart" value={values.cart} data-cart-field />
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
          <p class="cart-form-total">
            <span>
              Estimated subtotal <small>incl. GST</small>
            </span>
            <strong data-cart-total-copy>{preview?.totalText ?? ""}</strong>
          </p>
          <p class="actions">
            <button class="btn btn-primary btn-block" type="submit" data-cart-submit>
              Send order request on WhatsApp
            </button>
          </p>
          <p class="note">We save your request first, then open WhatsApp with the details typed in.</p>
        </form>
      </div>
    </div>
  </section>
);
