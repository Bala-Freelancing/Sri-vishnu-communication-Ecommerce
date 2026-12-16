/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { whatsAppLink } from "../../shared/india";
import { formatIst } from "../../shared/ist";
import type { DailyOffer } from "../../shared/offers";
import type { ShopSettings } from "../../shared/settings";
import { ChatIcon, STORE_ASSET_VERSION } from "./Layout";

/**
 * Today's offer, as a pop-up card. It is a closed <dialog>, so without JavaScript nothing shows;
 * offer.js opens it once per visit (browser session) for each version of the offer.
 */
export const OfferPopup: FC<{ offer: DailyOffer; shop: ShopSettings }> = ({ offer, shop }) => {
  const wa = offer.buttonKind === "whatsapp" ? whatsAppLink(shop.whatsappNumber, `Hi ${shop.shopName}, I saw today's offer: ${offer.headline}${offer.code ? ` (code ${offer.code})` : ""}. Please tell me more.`) : "";
  return (
    <>
      <dialog class="offer" id="daily-offer" data-offer={`${offer.id}-${offer.updatedAt}`} aria-labelledby="offer-title">
        {/* Focus starts on the card, so the close button is not drawn as focused on opening. */}
        <div class="offer-card" tabindex={-1} autofocus>
          <form method="dialog">
            <button class="offer-close" type="submit" aria-label="Close the offer">
              ×
            </button>
          </form>
          {offer.imageKey && <img class="offer-pic" src={`/media/${offer.imageKey}`} alt={offer.imageAlt} loading="lazy" decoding="async" />}
          <div class="offer-body">
            <p class="offer-eyebrow">Today's offer</p>
            <h2 class="offer-title" id="offer-title">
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
        </div>
      </dialog>
      <script src={`/static/offer.js?v=${STORE_ASSET_VERSION}`} defer />
    </>
  );
};
