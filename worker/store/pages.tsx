/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { brandSlug, collectionHref, COLLECTIONS, type Brand, type Category, type Collection, type ProductSummary } from "../../shared/catalogue";
import { formatIst } from "../../shared/ist";
import { formatRupees } from "../../shared/money";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, splitBrands, type ShopSettings } from "../../shared/settings";
import type { StoreBanner } from "../services/banners";
import type { StoreHeroSlide } from "../services/hero";
import { ChatIcon, enquiryText, STORE_ASSET_VERSION, whatsAppDisplay } from "./Layout";
import { ProductGrid } from "./catalogue-pages";
import { mapEmbed, mapsLink } from "./site";
import { ContactIcon } from "./icons";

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
  const wa = whatsAppDisplay(shop);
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
      {wa && (
        <div>
          <dt>WhatsApp</dt>
          <dd>
            <a href={whatsAppLink(shop.whatsappNumber, enquiryText(shop))} rel="noopener" target="_blank">
              {wa}
            </a>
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

/** Tile photos made from the shop's own product photos (scripts/showroom-tiles.py, see CREDITS.md). */
const COLLECTION_PHOTOS: Record<Collection["slug"], { src: string; w: number; h: number }> = {
  mobiles: { src: "/static/photos/col-mobiles.jpg", w: 1400, h: 700 },
  "smart-tvs": { src: "/static/photos/col-tvs.jpg", w: 1400, h: 700 },
  "home-appliances": { src: "/static/photos/col-home.jpg", w: 1000, h: 760 },
  wearables: { src: "/static/photos/col-audio.jpg", w: 1000, h: 760 },
  gadgets: { src: "/static/photos/col-gadgets.jpg", w: 1000, h: 760 },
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
      <h2 class="section-title display center ruled">Explore the showroom</h2>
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
                  <span class="bento-count">{n === 1 ? "1 product" : `${n} products`}</span>
                  <span class="bento-name">{col.name}</span>
                  <GoArrow />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

/** The nine category banners (the shop's own studio pictures), in the order they play. */
const CATEGORY_BANNERS = [
  { key: "smartphones", title: "Smartphones", line: "Apple, Samsung, OnePlus, Google and more", href: "/category/mobiles" },
  { key: "tvs", title: "Smart TVs", line: "4K and QLED screens for every room", href: "/category/smart-tvs" },
  { key: "acs", title: "Air conditioners", line: "Inverter split and window ACs", href: "/category/air-conditioners" },
  { key: "washers", title: "Washing machines", line: "Front load, top load and semi-automatic", href: "/category/washing-machines" },
  { key: "audio", title: "Audio", line: "Earbuds, headphones and speakers", href: "/category/audio-wearables?type=audio" },
  { key: "watches", title: "Smartwatches", line: "Apple Watch, Galaxy Watch and more", href: "/category/audio-wearables?type=smartwatches" },
  { key: "tablets", title: "Tablets", line: "iPad, Galaxy Tab, OnePlus Pad and more", href: "/category/tablets" },
  { key: "kitchen", title: "Kitchen appliances", line: "Mixers, ovens, kettles and cooktops", href: "/category/kitchen-appliances" },
  { key: "airfryers", title: "Air fryers", line: "Crisp food with little or no oil", href: "/category/kitchen-appliances?type=air-fryers" },
] as const;

/** The first screen: the category banners, full width. A swipeable row without JavaScript. */
/** One slide of the top banner, whoever filled it: a category banner, the owner's picture or a product. */
type TopSlide =
  | {
      kind: "picture";
      label: string;
      href: string;
      wide: { src: string; width?: number; height?: number };
      tall: { src: string; width?: number; height?: number } | null;
      alt: string;
      text: { eyebrow: string; title: string; line: string; button: string } | null;
    }
  | { kind: "product"; label: string; slide: Extract<StoreHeroSlide, { kind: "product" }> };

const categorySlides = (): TopSlide[] =>
  CATEGORY_BANNERS.map((b) => ({
    kind: "picture",
    label: b.title,
    href: b.href,
    wide: { src: `/static/banners/${b.key}-wide.jpg`, width: 1584, height: 672 },
    tall: { src: `/static/banners/${b.key}-tall.jpg`, width: 928, height: 1152 },
    alt: "",
    text: { eyebrow: "Shop by category", title: b.title, line: b.line, button: `Shop ${b.title.toLowerCase()}` },
  }));

const ownerSlides = (slides: StoreHeroSlide[]): TopSlide[] =>
  slides.map((h, i) =>
    h.kind === "product"
      ? { kind: "product", label: h.name, slide: h }
      : {
          kind: "picture",
          label: h.headline || h.imageAlt || `Banner ${i + 1}`,
          href: h.link,
          wide: { src: `/media/${h.imageKey}` },
          tall: h.imageTallKey ? { src: `/media/${h.imageTallKey}` } : null,
          alt: h.headline ? "" : h.imageAlt,
          text: h.headline || h.subtext || (h.buttonLabel && h.link) ? { eyebrow: "", title: h.headline, line: h.subtext, button: h.link ? h.buttonLabel : "" } : null,
        },
  );

/** A small arrow for links that lead on (banner buttons, showroom tiles, "All products"). */
export const GoArrow: FC = () => (
  <svg class="go-arrow" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

const SlideText: FC<{ eyebrow: string; title: string; line: string; button: string; price?: { now: number; mrp: number } }> = ({ eyebrow, title, line, button, price }) => {
  const off = price && price.mrp > price.now ? price.mrp - price.now : 0;
  return (
    <span class="cat-text">
      {eyebrow && <span class="cat-eyebrow">{eyebrow}</span>}
      {title && <span class="cat-title">{title}</span>}
      {line && <span class="cat-line">{line}</span>}
      {price && (
        <span class="cat-price">
          <strong>{formatRupees(price.now)}</strong>
          {off > 0 && (
            <>
              <s>MRP {formatRupees(price.mrp)}</s>
              <span>You save {formatRupees(off)}</span>
            </>
          )}
        </span>
      )}
      {button && (
        <span class="btn btn-gold">
          {button}
          <GoArrow />
        </span>
      )}
    </span>
  );
};

/**
 * The top of the home page: the owner's slides from admin → Banners, or the shop's nine category
 * banners when none is live. Without JavaScript it is a row you swipe; spotlight.js adds auto-play,
 * arrows and tabs.
 */
const TopBanner: FC<{ slides: StoreHeroSlide[] }> = ({ slides }) => {
  const own = slides.length > 0;
  const items = own ? ownerSlides(slides) : categorySlides();
  const many = items.length > 1;
  return (
    <section class="cat-hero" aria-roledescription="carousel" aria-label={own ? "Featured" : "Shop by category"} data-spotlight={many ? true : undefined}>
      <div class="spot-track" data-spot-track tabindex={many ? 0 : undefined} aria-live="off">
        {items.map((item, i) => {
          const first = i === 0;
          const label = `${i + 1} of ${items.length}: ${item.label}`;
          if (item.kind === "product") {
            const p = item.slide;
            return (
              <article class="cat-slide cat-product can-zoom" id={`cat-${i + 1}`} aria-roledescription="slide" aria-label={label}>
                <a href={`/products/${p.slug}`}>
                  <span class="cat-product-pic">
                    {p.imageSrc ? (
                      <img src={p.imageSrc} alt={p.imageAlt} loading={first ? "eager" : "lazy"} fetchpriority={first ? "high" : undefined} decoding="async" />
                    ) : (
                      <span class="no-photo">Photo coming soon</span>
                    )}
                  </span>
                  <SlideText eyebrow={p.brand} title={p.headline} line={p.subtext} button={p.buttonLabel} price={{ now: p.pricePaise, mrp: p.mrpPaise }} />
                </a>
              </article>
            );
          }
          const picture = (
            <>
              <picture>
                {item.tall && <source media="(max-width: 700px)" srcset={item.tall.src} width={item.tall.width} height={item.tall.height} />}
                <img src={item.wide.src} alt={item.alt} width={item.wide.width} height={item.wide.height} loading={first ? "eager" : "lazy"} fetchpriority={first ? "high" : undefined} decoding="async" />
              </picture>
              {item.text && <SlideText {...item.text} />}
            </>
          );
          return (
            <article class={["cat-slide", item.tall ? "" : "no-tall", own ? "can-zoom" : ""].filter(Boolean).join(" ")} id={`cat-${i + 1}`} aria-roledescription="slide" aria-label={label}>
              {item.href ? <a href={item.href}>{picture}</a> : <div>{picture}</div>}
            </article>
          );
        })}
      </div>
      {many && (
        <div class="wrap">
          <div class="spot-nav">
            <nav class="spot-tabs" aria-label={own ? "Banners" : "Categories"}>
              {items.map((item, i) => (
                <a href={`#cat-${i + 1}`} data-spot-tab={String(i)} aria-current={i === 0 ? "true" : undefined}>
                  <span class="sr-only">{item.label}</span>
                </a>
              ))}
            </nav>
          </div>
        </div>
      )}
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
  hero: StoreHeroSlide[];
  promo: StoreBanner | null;
}> = ({ shop, counts, products, brands, hero, promo }) => {
  const address = formatAddress(shop);
  const tel = telHref(shop.phone);
  return (
    <>
      <h1 class="sr-only">{shop.tagline || `${shop.shopName}: phones and home appliances${shop.city ? ` in ${shop.city}` : ""}`}</h1>
      <TopBanner slides={hero} />
      <script src={`/static/spotlight.js?v=${STORE_ASSET_VERSION}`} defer />

      <BrandStrip brands={stripBrands(splitBrands(shop.showroomBrands), brands)} />

      {products.length > 0 && (
        <section class="section">
          <div class="wrap">
            <div class="section-head">
              <h2 class="section-title ruled">New arrivals</h2>
              <a class="head-link" href="/products">
                All products
                <GoArrow />
              </a>
            </div>
            <ProductGrid products={products} adapt />
          </div>
        </section>
      )}

      <Collections counts={counts} />

      <section class="section">
        <div class="wrap">
          <div class="showroom">
            <img class="showroom-pic" src="/static/photos/hero-store.jpg" alt="" width={2000} height={1125} loading="lazy" decoding="async" />
            <div class="visit">
              <div>
                <h2 class="section-title ruled">Visit us{shop.city ? ` in ${shop.city}` : ""}</h2>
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
          <li>Add products to your cart, or tap “Request order” on a product.</li>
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
        <img class="story-pic-wide" src="/static/photos/col-mobiles.jpg" alt="" width={1400} height={700} loading="lazy" decoding="async" />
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
    <div class="wrap contact-grid">
      <div>
      <h1>Contact &amp; directions</h1>
      <p class="lead">Message us on WhatsApp for prices and availability, or drop in to see the products in person.</p>
      <div class="actions">
        <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
        <a class="btn btn-plain" href={mapsLink(shop)} rel="noopener" target="_blank">
          Open in Google Maps
        </a>
      </div>
      <VisitDetails shop={shop} />
      {(shop.instagramUrl || shop.facebookUrl || shop.xUrl) && (
        <p class="social">
          {shop.instagramUrl && (
            <a class="link" href={shop.instagramUrl} rel="noopener" target="_blank">
              <ContactIcon kind="instagram" />
              Instagram ›
            </a>
          )}
          {shop.facebookUrl && (
            <a class="link" href={shop.facebookUrl} rel="noopener" target="_blank">
              <ContactIcon kind="facebook" />
              Facebook ›
            </a>
          )}
          {shop.xUrl && (
            <a class="link" href={shop.xUrl} rel="noopener" target="_blank">
              <ContactIcon kind="x" />
              X (Twitter) ›
            </a>
          )}
        </p>
      )}
      </div>
      {/* The showroom on a map, from the location in Shop details; the button above opens it in Maps. */}
      {/* width/height give the frame its size before the stylesheet does: Google lays the map out for the size it is first given. */}
      <iframe class="contact-map" src={mapEmbed(shop)} title={`Map: ${shop.shopName}`} width={640} height={480} loading="lazy" referrerpolicy="no-referrer-when-downgrade" />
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
