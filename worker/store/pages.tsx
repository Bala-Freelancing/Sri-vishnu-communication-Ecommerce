/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { Brand, Category, ProductSummary } from "../../shared/catalogue";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, type ShopSettings } from "../../shared/settings";
import { ChatIcon, enquiryText } from "./Layout";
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

/** Stock photos for the category tiles (public/static/photos, see CREDITS.md). Others show a product picture. */
const COLLECTION_PHOTOS: Record<string, { src: string; w: number; h: number }> = {
  mobiles: { src: "/static/photos/col-mobiles.jpg", w: 1400, h: 1050 },
  "smart-tvs": { src: "/static/photos/col-tvs.jpg", w: 1400, h: 934 },
  refrigerators: { src: "/static/photos/col-fridges.jpg", w: 1200, h: 800 },
  "washing-machines": { src: "/static/photos/col-washing.jpg", w: 1200, h: 800 },
  "air-conditioners": { src: "/static/photos/col-ac.jpg", w: 1200, h: 800 },
  "audio-wearables": { src: "/static/photos/col-audio.jpg", w: 1000, h: 1500 },
};

/** Big picture card with the headline on it, like the Sabina template's opening. No banners, no slides. */
const Hero: FC<{ shop: ShopSettings }> = ({ shop }) => (
  <section class="wrap">
    <div class="hero">
      <img class="hero-pic" src="/static/photos/hero-store.jpg" alt="" width={2000} height={1125} fetchpriority="high" decoding="async" />
      <div class="hero-text">
        <h1>{shop.tagline || "Phones and home appliances from top brands"}</h1>
        <p class="hero-sub">
          {shop.shopName}
          {shop.city ? ` · ${shop.city}` : ""}
        </p>
      </div>
      <p class="hero-actions">
        <a class="btn btn-light" href="/products">
          Shop collection
        </a>
        <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
      </p>
    </div>
  </section>
);

/** Brand names drifting slowly across the page (CSS only; stops for reduced motion and on hover). */
const BrandStrip: FC<{ brands: Brand[] }> = ({ brands }) => {
  if (brands.length === 0) return null;
  // Repeat short lists so one copy is wider than the screen; the second copy makes the loop seamless.
  const base = brands.length < 6 ? Array.from({ length: Math.ceil(6 / brands.length) }, () => brands).flat() : brands;
  const row = (copy: boolean) => (
    <ul class="brand-row" aria-hidden={copy ? "true" : undefined}>
      {base.map((b, i) => (
        <li>
          <a href={`/brands/${b.slug}`} tabindex={copy || i >= brands.length ? -1 : undefined} aria-hidden={!copy && i >= brands.length ? "true" : undefined}>
            {b.name}
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <section class="brands-band" aria-labelledby="brands-title">
      <div class="wrap">
        <h2 id="brands-title" class="section-title center">
          Brands in our showroom
        </h2>
        <p class="section-sub center">One shop for every brand you are comparing.</p>
      </div>
      <div class={base.length > 12 ? "brand-strip brand-strip-long" : "brand-strip"}>
        <div class="brand-track">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </section>
  );
};

/** Bento of category tiles with photos: the first is the tall one. */
const Collections: FC<{ categories: Category[]; counts: Map<string, number>; products: ProductSummary[] }> = ({ categories, counts, products }) => {
  const withPhoto = categories.filter((c) => COLLECTION_PHOTOS[c.slug]);
  const others = categories.filter((c) => !COLLECTION_PHOTOS[c.slug]);
  return (
    <section class="section">
      <div class="wrap">
        <h2 class="section-title center">Our collections</h2>
        <p class="section-sub center">Mobiles, TVs and home appliances, side by side in one showroom.</p>
        <ul class="bento">
          {withPhoto.map((c) => {
            const photo = COLLECTION_PHOTOS[c.slug]!;
            const n = counts.get(c.slug) ?? 0;
            return (
              <li>
                <a href={`/category/${c.slug}`}>
                  <img src={photo.src} alt="" width={photo.w} height={photo.h} loading="lazy" decoding="async" />
                  <span class="bento-text">
                    <span class="bento-name">{c.name}</span>
                    <span class="bento-count">{n === 1 ? "1 product" : `${n} products`}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        {others.length > 0 && (
          <p class="also">
            Also in the shop:{" "}
            {others.map((c, i) => (
              <>
                {i > 0 && " · "}
                <a href={`/category/${c.slug}`}>{c.name}</a>
              </>
            ))}
          </p>
        )}
        {withPhoto.length === 0 && products.length === 0 && <p class="also">Products are being added. Message us for anything you need.</p>}
      </div>
    </section>
  );
};

const Icon: FC<{ d: string }> = ({ d }) => (
  <svg class="feature-icon" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** Four plain promises, each one the shop can keep. */
const Features: FC<{ shop: ShopSettings }> = ({ shop }) => (
  <section class="section">
    <div class="wrap">
      <ul class="features">
        <li>
          <Icon d="M4 7h16M4 12h16M4 17h10" />
          <h3>Many brands, one shop</h3>
          <p>Compare phones, TVs and appliances from different brands in one visit.</p>
        </li>
        <li>
          <Icon d="M12 3v18M8 7h6a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h7" />
          <h3>Prices include GST</h3>
          <p>The price on the page is the price you pay at the counter.</p>
        </li>
        <li>
          <Icon d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2z" />
          <h3>Order on WhatsApp</h3>
          <p>Fill your cart, send the order, and the shop confirms it with you.</p>
        </li>
        <li>
          <Icon d="M3 10.5 12 4l9 6.5V20H3zM9 20v-6h6v6" />
          <h3>Pick up or delivery</h3>
          <p>Collect from the showroom{shop.city ? ` in ${shop.city}` : ""}, or ask us about delivery near you.</p>
        </li>
      </ul>
    </div>
  </section>
);

const PreBookCard: FC = () => (
  <section class="section">
    <div class="wrap">
      <div class="split">
        <div class="split-text">
          <h2 class="section-title">Pre-book an upcoming launch</h2>
          <p class="section-sub">Tell us the phone or appliance you are waiting for. We call you when it arrives and keep one aside for you.</p>
          <p class="actions">
            <a class="btn btn-dark" href="/pre-book">
              Pre-book now
            </a>
          </p>
        </div>
        <img class="split-pic" src="/static/photos/about-store.jpg" alt="" width={1400} height={2100} loading="lazy" decoding="async" />
      </div>
    </div>
  </section>
);

export const HomePage: FC<{ shop: ShopSettings; categories: Category[]; counts: Map<string, number>; products: ProductSummary[]; brands: Brand[] }> = ({ shop, categories, counts, products, brands }) => {
  const address = formatAddress(shop);
  const tel = telHref(shop.phone);
  return (
    <>
      <Hero shop={shop} />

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

      <BrandStrip brands={brands} />

      {categories.length > 0 && <Collections categories={categories} counts={counts} products={products} />}

      <Features shop={shop} />

      <PreBookCard />

      <section class="section">
        <div class="wrap">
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
      </section>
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
