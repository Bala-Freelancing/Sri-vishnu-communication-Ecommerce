/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { whatsAppLink } from "../../shared/india";
import { formatIst } from "../../shared/ist";
import type { DailyOffer } from "../../shared/offers";
import type { ShopSettings } from "../../shared/settings";
import { ChatIcon, STORE_ASSET_VERSION } from "./Layout";

const Slide: FC<{ offer: DailyOffer; shop: ShopSettings; n: number; of: number }> = ({ offer, shop, n, of }) => {
  const wa = offer.buttonKind === "whatsapp" ? whatsAppLink(shop.whatsappNumber, `Hi ${shop.shopName}, I saw today's offer: ${offer.headline}${offer.code ? ` (code ${offer.code})` : ""}. Please tell me more.`) : "";
  const titleId = n === 1 ? "offer-title" : `offer-title-${n}`;
  return (
    <article class="offer-slide" data-offer-slide aria-labelledby={titleId} aria-roledescription={of > 1 ? "slide" : undefined}>
      {offer.imageKey && <img class="offer-pic" src={`/media/${offer.imageKey}`} alt={offer.imageAlt} loading="lazy" decoding="async" />}
      <div class="offer-body">
        <p class="offer-eyebrow">Today's offer</p>
        <h2 class="offer-title" id={titleId}>
          {offer.headline}
        </h2>
        {offer.subtext && <p class="offer-line">{offer.subtext}</p>}
        {offer.code && (
          <p class="offer-code">
            Use code <strong>{offer.code}</strong>
          </p>
        )}
        {offer.showUntil !== null && <p class="offer-until">Offer ends {formatIst(offer.showUntil)}</p>}
        {offer.buttonKind === "page" && (
          <a class="btn btn-gold" href={offer.link}>
            {offer.buttonLabel || "View offer"}
          </a>
        )}
        {wa && (
          <a class="btn btn-wa" href={wa} rel="noopener" target="_blank">
            <ChatIcon />
            {offer.buttonLabel || "Ask on WhatsApp"}
          </a>
        )}
      </div>
    </article>
  );
};

/**
 * Today's offers, as one pop-up card. It is a closed <dialog>, so without JavaScript nothing shows;
 * offer.js opens it once per visit (browser session) for each set of offer versions. Two or three
 * live offers become slides with dots, which offer.js moves on by itself once round.
 */
export const OfferPopup: FC<{ offers: DailyOffer[]; shop: ShopSettings }> = ({ offers, shop }) => {
  const many = offers.length > 1;
  return (
    <>
      <dialog
        class={many ? "offer offer-many" : "offer"}
        id="daily-offer"
        data-offer={offers.map((o) => `${o.id}-${o.updatedAt}`).join(".")}
        aria-labelledby={many ? undefined : "offer-title"}
        aria-label={many ? "Today's offers" : undefined}
      >
        {/* Focus starts on the card, so the close button is not drawn as focused on opening. */}
        <div class="offer-card" tabindex={-1} autofocus>
          <form method="dialog">
            <button class="offer-close" type="submit" aria-label={many ? "Close the offers" : "Close the offer"}>
              ×
            </button>
          </form>
          <div class="offer-track" data-offer-track>
            {offers.map((offer, i) => (
              <Slide offer={offer} shop={shop} n={i + 1} of={offers.length} />
            ))}
          </div>
          {many && (
            <div class="offer-dots" role="group" aria-label="Choose an offer">
              {offers.map((offer, i) => (
                <button type="button" data-offer-dot={String(i)} aria-current={i === 0 ? "true" : undefined}>
                  <span class="sr-only">{offer.headline}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </dialog>
      <script src={`/static/offer.js?v=${STORE_ASSET_VERSION}`} defer />
    </>
  );
};
