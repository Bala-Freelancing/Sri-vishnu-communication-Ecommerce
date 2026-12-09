/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { formatIst } from "../../shared/ist";
import { whatsAppLink } from "../../shared/india";
import type { ShopSettings } from "../../shared/settings";
import type { StoreBanner } from "../services/banners";
import { ChatIcon } from "./Layout";

export const formatLaunch = formatIst;

export function bannerWhatsAppText(shopName: string, b: StoreBanner, now: number): string {
  const what = b.productName ?? b.headline;
  const when = b.launchAt ? (b.launchAt > now ? ` (launching ${formatLaunch(b.launchAt)})` : "") : "";
  return `Hi ${shopName}, I'd like to book ${what}${when}.`;
}

const Slide: FC<{ b: StoreBanner; shop: ShopSettings; now: number; first: boolean }> = ({ b, shop, now, first }) => {
  // Booking is for new launches; an ordinary banner just points at its product.
  const book = b.kind === "launch" ? whatsAppLink(shop.whatsappNumber, bannerWhatsAppText(shop.shopName, b, now)) : null;
  return (
    <article class={`banner banner-${b.theme}`} id={`banner-${b.id}`}>
      <div class="banner-text">
        <h2>{b.headline}</h2>
        {b.subtext && <p class="banner-sub">{b.subtext}</p>}
        {b.kind === "launch" && b.launchAt && (
          <p class="banner-when">
            {b.launchAt > now ? "Launching" : "Launched"} {formatLaunch(b.launchAt)}
          </p>
        )}
        <p class="actions">
          {book && (
            <a class="btn btn-wa" href={book} rel="noopener" target="_blank">
              <ChatIcon />
              Book now
            </a>
          )}
          {b.productSlug && (
            <a class="link" href={`/products/${b.productSlug}`}>
              See details ›
            </a>
          )}
        </p>
      </div>
      {b.videoKey ? (
        <div class="banner-pic banner-video">
          <video
            src={`/media/${b.videoKey}`}
            poster={b.imageKey ? `/media/${b.imageKey}` : undefined}
            aria-label={b.imageAlt || b.headline}
            muted
            loop
            playsinline
            controls
            preload="metadata"
          />
        </div>
      ) : b.imageKey ? (
        <div class="banner-pic">
          <img
            src={`/media/${b.imageKey}`}
            alt={b.imageAlt}
            width={800}
            height={600}
            loading={first ? "eager" : "lazy"}
            fetchpriority={first ? "high" : "auto"}
            decoding="async"
          />
        </div>
      ) : null}
    </article>
  );
};

/** Launch banners at the top of the home page. Several banners swipe sideways; links jump between them without JavaScript. */
export const Banners: FC<{ banners: StoreBanner[]; shop: ShopSettings; now: number }> = ({ banners, shop, now }) => {
  if (!banners.length) return <></>;
  return (
    <section class="banners" aria-label="New launches">
      <div class="banner-track">
        {banners.map((b, i) => (
          <Slide b={b} shop={shop} now={now} first={i === 0} />
        ))}
      </div>
      {banners.some((b) => b.videoKey) && <script src="/static/banner.js" defer />}
      {banners.length > 1 && (
        <nav class="banner-dots" aria-label="Choose a banner">
          {banners.map((b, i) => (
            <a href={`#banner-${b.id}`} aria-label={`Banner ${i + 1} of ${banners.length}: ${b.headline}`} />
          ))}
        </nav>
      )}
    </section>
  );
};
