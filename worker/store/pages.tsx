/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { brandSlug, collectionHref, COLLECTIONS, type Brand, type Category, type Collection, type ProductSummary, type SpotlightProduct } from "../../shared/catalogue";
import { formatIst } from "../../shared/ist";
import { formatRupees } from "../../shared/money";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, splitBrands, type ShopSettings } from "../../shared/settings";
import type { StoreBanner } from "../services/banners";
import { ChatIcon, enquiryText, STORE_ASSET_VERSION } from "./Layout";
import { ProductGrid } from "./catalogue-pages";
import { mapsLink } from "./site";

export const WhatsAppButton: FC<{ shop: ShopSettings; label: string }> = ({ shop, label }) => {
  const href = whatsAppLink(shop.whatsappNumber, enquiryText(shop));
  if (!href) return null;
  return (
    <a class="btn btn-wa" href={href} rel="noopener" target="_blank">
      <ChatIcon />
      {label}
    </a>
  );
};

/** Address, hours and ways to reach the shop. Shared by Home and Contact. */
const VisitDetails: FC<{ shop: ShopSettings }> = ({ shop }) => {
  const address = formatAddress(shop);
  const tel = telHref(shop.phone);
  return (
    <dl class="details">
      {address && (
        <div>
          <dt>Address</dt>
          <dd>{address}</dd>
        </div>
      )}
      {shop.openingHours && (
        <div>
          <dt>Open</dt>
          <dd>{shop.openingHours}</dd>
        </div>
      )}
      {tel && (
        <div>
          <dt>Phone</dt>
          <dd>
            <a href={tel}>{shop.phone}</a>
          </dd>
        </div>
      )}
      {shop.email && (
        <div>
          <dt>Email</dt>
          <dd>
            <a href={`mailto:${shop.email}`}>{shop.email}</a>
          </dd>
        </div>
      )}
    </dl>
  );
};

/** Stock photos for the collection tiles (public/static/photos, see CREDITS.md). */
const COLLECTION_PHOTOS: Record<Collection["slug"], { src: string; w: number; h: number }> = {
  mobiles: { src: "/static/photos/col-mobiles.jpg", w: 1400, h: 1050 },
  "smart-tvs": { src: "/static/photos/col-tvs.jpg", w: 1400, h: 934 },
  "home-appliances": { src: "/static/photos/col-home.jpg", w: 1400, h: 933 },
  wearables: { src: "/static/photos/col-audio.jpg", w: 1000, h: 1500 },
  gadgets: { src: "/static/photos/col-gadgets.jpg", w: 1400, h: 933 },
};

/** One name in the brand strip: a link when the brand has products in the store. */
export interface StripBrand {
  name: string;
  slug: string | null;
}

/** The brand list for the strip: the owner's list from Shop details, then any other brand that has products. */
export function stripBrands(showroom: string[], withProducts: Brand[]): StripBrand[] {
  const linked = new Map(withProducts.map((b) => [b.slug, b]));
  const seen = new Set<string>();
  const out: StripBrand[] = [];
  for (const name of [...showroom, ...withProducts.map((b) => b.name)]) {
    const slug = brandSlug(name);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ name, slug: linked.has(slug) ? slug : null });
  }
  return out;
}

/** Brand names drifting slowly across the page (CSS only; stops for reduced motion and on hover). */
const BrandStrip: FC<{ brands: StripBrand[] }> = ({ brands }) => {
  if (brands.length === 0) return null;
  // Repeat short lists so one copy is wider than the screen; the second copy makes the loop seamless.
  const base = brands.length < 8 ? Array.from({ length: Math.ceil(8 / brands.length) }, () => brands).flat() : brands;
  const row = (copy: boolean) => (
    <ul class="brand-row" aria-hidden={copy ? "true" : undefined}>
      {base.map((b, i) => {
        const hidden = copy || i >= brands.length;
        return (
          <li aria-hidden={!copy && i >= brands.length ? "true" : undefined}>
            {b.slug ? (
              <a href={`/brands/${b.slug}`} tabindex={hidden ? -1 : undefined}>
                {b.name}
              </a>
            ) : (
              <span>{b.name}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section class="brands-band" aria-labelledby="brands-title">
      <h2 id="brands-title" class="sr-only">
        Brands in our showroom
      </h2>
      <div class={base.length > 14 ? "brand-strip brand-strip-long" : "brand-strip"}>
        <div class="brand-track">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </section>
  );
};

/** Five tiles: Mobiles and Smart TVs wide on top, the other three below. */
const Collections: FC<{ counts: Map<string, number> }> = ({ counts }) => (
  <section class="section">
    <div class="wrap">
      <h2 class="section-title display center">Explore the showroom</h2>
      <p class="section-sub center">Phones, TVs, home appliances, wearables and gadgets, side by side.</p>
      <ul class="bento">
        {COLLECTIONS.map((col) => {
          const photo = COLLECTION_PHOTOS[col.slug];
          const n = col.categories.reduce((sum, slug) => sum + (counts.get(slug) ?? 0), 0);
          return (
            <li>
              <a href={collectionHref(col)}>
                <img src={photo.src} alt="" width={photo.w} height={photo.h} loading="lazy" decoding="async" />
                <span class="bento-text">
                  <span class="bento-name">{col.name}</span>
                  <span class="bento-count">{n === 1 ? "1 product" : `${n} products`}</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

const Check: FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

/** The nine category banners (the shop's own studio pictures), in the order they play. */
const CATEGORY_BANNERS = [
  { key: "smartphones", title: "Smartphones", line: "Apple, Samsung, OnePlus, Google and more", href: "/category/mobiles" },
  { key: "tvs", title: "Smart TVs", line: "4K and QLED screens for every room", href: "/category/smart-tvs" },
  { key: "acs", title: "Air conditioners", line: "Inverter split and window ACs", href: "/category/air-conditioners" },
  { key: "washers", title: "Washing machines", line: "Front load, top load and semi-automatic", href: "/category/washing-machines" },
  { key: "audio", title: "Audio", line: "Earbuds, headphones and speakers", href: "/category/audio-wearables" },
  { key: "watches", title: "Smartwatches", line: "Apple Watch, Galaxy Watch and more", href: "/category/audio-wearables" },
  { key: "tablets", title: "Tablets", line: "iPad, Galaxy Tab, OnePlus Pad and more", href: "/category/tablets" },
  { key: "kitchen", title: "Kitchen appliances", line: "Mixers, ovens, kettles and cooktops", href: "/category/kitchen-appliances" },
  { key: "airfryers", title: "Air fryers", line: "Crisp food with little or no oil", href: "/category/kitchen-appliances?q=air+fryer" },
] as const;

/** The first screen: the category banners, full width. A swipeable row without JavaScript. */
const CategoryHero: FC = () => (
  <section class="cat-hero" aria-roledescription="carousel" aria-label="Shop by category" data-spotlight>
    <div class="spot-track" data-spot-track tabindex={0} aria-live="off">
      {CATEGORY_BANNERS.map((b, i) => (
        <article class="cat-slide" id={`cat-${i + 1}`} aria-roledescription="slide" aria-label={`${i + 1} of ${CATEGORY_BANNERS.length}: ${b.title}`}>
          <a href={b.href}>
            <picture>
              <source media="(max-width: 700px)" srcset={`/static/banners/${b.key}-tall.jpg`} width="928" height="1152" />
              <img src={`/static/banners/${b.key}-wide.jpg`} alt="" width={1584} height={672} loading={i === 0 ? "eager" : "lazy"} fetchpriority={i === 0 ? "high" : undefined} decoding="async" />
            </picture>
            <span class="cat-text">
              <span class="cat-eyebrow">Shop by category</span>
              <span class="cat-title">{b.title}</span>
              <span class="cat-line">{b.line}</span>
              <span class="btn btn-gold">Shop {b.title.toLowerCase()}</span>
            </span>
          </a>
        </article>
      ))}
    </div>
    <div class="wrap">
      <div class="spot-nav">
        <nav class="spot-tabs" aria-label="Categories">
          {CATEGORY_BANNERS.map((b, i) => (
            <a href={`#cat-${i + 1}`} data-spot-tab={String(i)} aria-current={i === 0 ? "true" : undefined}>
              {b.title}
            </a>
          ))}
        </nav>
        <p class="spot-count" data-spot-count>
          1 / {CATEGORY_BANNERS.length}
        </p>
        <button class="spot-arrow js-only" type="button" data-spot-prev aria-label="Previous category" hidden>
          ‹
        </button>
        <button class="spot-arrow js-only" type="button" data-spot-next aria-label="Next category" hidden>
          ›
        </button>
      </div>
    </div>
  </section>
);

/** The same banners further down the page, as a row of tall cards. */
const CategoryStrip: FC = () => (
  <section class="section">
    <div class="wrap">
      <div class="section-head">
        <h2 class="section-title">Shop by category</h2>
        <a class="head-link" href="/products">
          All products
        </a>
      </div>
      <ul class="cat-strip">
        {CATEGORY_BANNERS.map((b) => (
          <li>
            <a href={b.href}>
              <img src={`/static/banners/${b.key}-tall.jpg`} alt="" width={928} height={1152} loading="lazy" decoding="async" />
              <span class="cat-strip-name">{b.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

/**
 * The home page spotlight: a few products the owner chose, each for a time window.
 * Without JavaScript it is a row you swipe or scroll; spotlight.js adds auto-play, arrows and tabs.
 */
const Spotlight: FC<{ shop: ShopSettings; items: SpotlightProduct[] }> = ({ shop, items }) => {
  if (items.length === 0) return null;
  return (
    <section class="spotlight" aria-roledescription="carousel" aria-label="In the spotlight" data-spotlight>
      <div class="wrap">
        <div class="spot-track" data-spot-track tabindex={0} aria-live="off">
          {items.map((p, i) => {
            const off = p.mrpPaise > p.pricePaise ? Math.floor(((p.mrpPaise - p.pricePaise) * 100) / p.mrpPaise) : 0;
            const ask = whatsAppLink(shop.whatsappNumber, `Hi ${shop.shopName}, I'm interested in ${p.name} (${formatRupees(p.pricePaise)}). Is it available?`);
            return (
              <article class="spot-slide" id={`spot-${i + 1}`} aria-roledescription="slide" aria-label={`${i + 1} of ${items.length}: ${p.name}`}>
                <div class="spot-text">
                  <p class="spot-eyebrow">{p.brand ? `${p.brand} · In the spotlight` : "In the spotlight"}</p>
                  <h2>
                    <a href={`/products/${p.slug}`}>{p.name}</a>
                  </h2>
                  {p.tagline && <p class="spot-tagline">{p.tagline}</p>}
                  <p class="spot-price">
                    <strong>{formatRupees(p.pricePaise)}</strong>
                    {off > 0 && (
                      <>
                        <s>MRP {formatRupees(p.mrpPaise)}</s>
                        <span class="spot-save">You save {formatRupees(p.mrpPaise - p.pricePaise)}</span>
                      </>
                    )}
                  </p>
                  {p.highlights.length > 0 && (
                    <ul class="spot-points">
                      {p.highlights.map((h) => (
                        <li>
                          <Check />
                          {h}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p class="spot-actions">
                    {p.stock > 0 ? (
                      <>
                        <button class="btn btn-light js-only" type="button" data-add-to-cart data-variant={String(p.variantId)} data-colour="" data-max={String(Math.min(p.stock, 10))} hidden>
                          Add to cart
                        </button>
                        <a class="btn btn-ghost" href={`/products/${p.slug}`}>
                          View details
                        </a>
                      </>
                    ) : (
                      <a class="btn btn-light" href={`/products/${p.slug}`}>
                        View details
                      </a>
                    )}
                    {ask && (
                      <a class="btn btn-wa" href={ask} rel="noopener" target="_blank">
                        <ChatIcon />
                        WhatsApp
                      </a>
                    )}
                  </p>
                  <p class="spot-note">
                    {p.stock > 0 ? "In stock" : "Out of stock, ask us when it's back"} · Price includes GST{shop.city ? ` · Pickup in ${shop.city}` : ""}
                  </p>
                </div>
                <a class="spot-pic" href={`/products/${p.slug}`} tabindex={-1} aria-hidden="true">
                  {p.imageSrc && <img src={p.imageSrc} alt="" width={900} height={900} loading={i === 0 ? "eager" : "lazy"} fetchpriority={i === 0 ? "high" : undefined} decoding="async" />}
                  {off > 0 && <span class="spot-badge">{off}% off</span>}
                </a>
              </article>
            );
          })}
        </div>
        {items.length > 1 && (
          <div class="spot-nav">
            <nav class="spot-tabs" aria-label="Spotlight products">
              {items.map((p, i) => (
                <a href={`#spot-${i + 1}`} data-spot-tab={String(i)} aria-current={i === 0 ? "true" : undefined}>
                  {p.name}
                </a>
              ))}
            </nav>
            <p class="spot-count" data-spot-count>
              1 / {items.length}
            </p>
            <button class="spot-arrow js-only" type="button" data-spot-prev aria-label="Previous product" hidden>
              ‹
            </button>
            <button class="spot-arrow js-only" type="button" data-spot-next aria-label="Next product" hidden>
              ›
            </button>
          </div>
        )}
        <p class="cart-added spot-added" data-cart-added role="status" hidden>
          Added to your cart. <a href="/cart">View cart</a>
        </p>
      </div>
    </section>
  );
};

/**
 * The promo slot under the collections, controlled from admin → Home promo: a new launch to
 * pre-book, else the owner's ad photo, else nothing.
 */
const Promo: FC<{ promo: StoreBanner | null }> = ({ promo }) => {
  if (!promo) return null;
  const launch = promo.kind === "launch";
  const cta = launch
    ? { href: `/pre-book?item=${encodeURIComponent(promo.productName ?? promo.headline)}`, label: "Pre-book now" }
    : promo.productSlug
      ? { href: `/products/${promo.productSlug}`, label: "View product" }
      : null;
  return (
    <section class="section">
      <div class="wrap">
        <div class={promo.imageKey ? "split" : "split split-text-only"}>
          <div class="split-text">
            {launch && (
              <p class="spot-eyebrow dark">
                New launch{promo.launchAt ? ` · ${formatIst(promo.launchAt)}` : ""}
              </p>
            )}
            <h2 class="section-title display">{promo.headline}</h2>
            {promo.subtext && <p class="section-sub">{promo.subtext}</p>}
            {cta && (
              <p class="actions">
                <a class="btn btn-dark" href={cta.href}>
                  {cta.label}
                </a>
              </p>
            )}
          </div>
          {promo.imageKey && <img class="split-pic" src={`/media/${promo.imageKey}`} alt={promo.imageAlt} width={1200} height={900} loading="lazy" decoding="async" />}
        </div>
      </div>
    </section>
  );
};

export const HomePage: FC<{
  shop: ShopSettings;
  counts: Map<string, number>;
  products: ProductSummary[];
  brands: Brand[];
  spotlight: SpotlightProduct[];
  promo: StoreBanner | null;
}> = ({ shop, counts, products, brands, spotlight, promo }) => {
  const address = formatAddress(shop);
  const tel = telHref(shop.phone);
  return (
    <>
      <h1 class="sr-only">{shop.tagline || `${shop.shopName}: phones and home appliances${shop.city ? ` in ${shop.city}` : ""}`}</h1>
      <CategoryHero />
      <Spotlight shop={shop} items={spotlight} />
      <script src={`/static/spotlight.js?v=${STORE_ASSET_VERSION}`} defer />

      <BrandStrip brands={stripBrands(splitBrands(shop.showroomBrands), brands)} />

      {products.length > 0 && (
        <section class="section">
          <div class="wrap">
            <div class="section-head">
              <h2 class="section-title">New arrivals</h2>
              <a class="head-link" href="/products">
                All products
              </a>
            </div>
            <ProductGrid products={products} />
          </div>
        </section>
      )}

      <CategoryStrip />

      <Collections counts={counts} />

      <section class="section">
        <div class="wrap">
          <div class="showroom">
            <img class="showroom-pic" src="/static/photos/hero-store.jpg" alt="" width={2000} height={1125} loading="lazy" decoding="async" />
            <div class="visit">
              <div>
                <h2 class="section-title">Visit us{shop.city ? ` in ${shop.city}` : ""}</h2>
                <p class="section-sub">See the products in person, or order on WhatsApp and pick up from the showroom.</p>
                <p class="actions">
                  <a class="btn btn-dark" href={mapsLink(shop)} rel="noopener" target="_blank">
                    Get directions
                  </a>
                  <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
                </p>
              </div>
              <dl class="visit-facts">
                {address && (
                  <div>
                    <dt>Address</dt>
                    <dd>{address}</dd>
                  </div>
                )}
                {shop.openingHours && (
                  <div>
                    <dt>Open</dt>
                    <dd>{shop.openingHours}</dd>
                  </div>
                )}
                {tel && (
                  <div>
                    <dt>Phone</dt>
                    <dd>
                      <a href={tel}>{shop.phone}</a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <Promo promo={promo} />
    </>
  );
};

export const AboutPage: FC<{ shop: ShopSettings; categories: Category[]; brands: Brand[] }> = ({ shop, categories, brands }) => (
  <>
    <section class="story-band">
      <img src="/static/photos/hero-store.jpg" alt="" width={2000} height={1125} decoding="async" />
      <div class="wrap">
        <h1>Our story</h1>
        <p>
          {shop.shopName}
          {shop.city ? `, ${shop.city}` : ""}: phones and home appliances from the brands you trust, in one showroom.
        </p>
      </div>
    </section>

    <section class="wrap story-quote">
      <p class="story-mark">{shop.shopName}</p>
      <blockquote>“Help every customer choose the right product, at an honest price, and be there after the sale.”</blockquote>
    </section>

    <section class="wrap story-grid">
      <img class="story-pic-tall" src="/static/photos/about-store.jpg" alt="" width={1400} height={2100} loading="lazy" decoding="async" />
      <div class="story-text">
        <h2>Who we are</h2>
        <p>
          We are a {categories.length > 4 ? "mobile and home appliance" : "mobile and electronics"} showroom{shop.city ? ` in ${shop.city}` : ""}
          {shop.district && shop.district !== shop.city ? `, ${shop.district} district` : ""}. Come in to see and compare products side by side, or browse here and order on
          WhatsApp.
        </p>
        <p>
          We stock {categories.map((c) => c.name).join(", ")}
          {brands.length > 0 ? ` from ${brands.slice(0, 6).map((b) => b.name).join(", ")}${brands.length > 6 ? " and more" : ""}` : ""}.
        </p>
        <h3>How ordering works</h3>
        <ol class="plain-list">
          <li>Add products to your cart, or tap “Order now” on a product.</li>
          <li>Enter your name and mobile number. We save the order and open WhatsApp with the details filled in.</li>
          <li>The shop confirms price, stock and pickup or delivery with you. You pay at the showroom or on delivery.</li>
        </ol>
        <p class="actions">
          <a class="btn btn-dark" href="/products">
            Browse products
          </a>
          <a class="btn btn-outline" href="/contact">
            Contact &amp; directions
          </a>
        </p>
        <img class="story-pic-wide" src="/static/photos/col-mobiles.jpg" alt="" width={1400} height={1050} loading="lazy" decoding="async" />
      </div>
    </section>
  </>
);

/** A plain text page (privacy, terms, delivery). Sections are fixed text written for this shop. */
export const InfoPage: FC<{ title: string; intro: string; updated: string; sections: { heading: string; paras: string[] }[] }> = ({ title, intro, updated, sections }) => (
  <section class="page info">
    <div class="wrap narrow-text">
      <h1>{title}</h1>
      <p class="lead">{intro}</p>
      <p class="note">Last updated {updated}</p>
      {sections.map((s) => (
        <section class="info-block">
          <h2>{s.heading}</h2>
          {s.paras.map((p) => (
            <p>{p}</p>
          ))}
        </section>
      ))}
    </div>
  </section>
);

export const ContactPage: FC<{ shop: ShopSettings }> = ({ shop }) => (
  <section class="page">
    <div class="wrap">
      <h1>Contact &amp; directions</h1>
      <p class="lead">Message us on WhatsApp for prices and availability, or drop in to see the products in person.</p>
      <div class="actions">
        <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
        <a class="btn btn-plain" href={mapsLink(shop)} rel="noopener" target="_blank">
          Open in Google Maps
        </a>
      </div>
      <VisitDetails shop={shop} />
      {(shop.instagramUrl || shop.facebookUrl) && (
        <p class="social">
          {shop.instagramUrl && (
            <a class="link" href={shop.instagramUrl} rel="noopener" target="_blank">
              Instagram ›
            </a>
          )}
          {shop.facebookUrl && (
            <a class="link" href={shop.facebookUrl} rel="noopener" target="_blank">
              Facebook ›
            </a>
          )}
        </p>
      )}
    </div>
  </section>
);

export const NotFoundPage: FC = () => (
  <section class="page center">
    <div class="wrap">
      <h1>Page not found</h1>
      <p class="lead">The page you're looking for has moved or doesn't exist.</p>
      <p>
        <a class="btn btn-primary" href="/">
          Go to the home page
        </a>
      </p>
    </div>
  </section>
);

/** Shown when a page fails. Standalone: it must not need the database. */
export const ServerErrorPage: FC = () => (
  <html lang="en-IN">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>Something went wrong</title>
      <link rel="stylesheet" href="/static/store.css" />
    </head>
    <body>
      <main class="page center">
        <div class="wrap">
          <h1>Something went wrong</h1>
          <p class="lead">Please try again in a moment.</p>
          <p>
            <a class="btn btn-primary" href="/">
              Go to the home page
            </a>
          </p>
        </div>
      </main>
    </body>
  </html>
);
