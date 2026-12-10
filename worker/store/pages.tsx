/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { Category, ProductSummary } from "../../shared/catalogue";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, type ShopSettings } from "../../shared/settings";
import { ChatIcon, enquiryText } from "./Layout";
import type { StoreBanner } from "../services/banners";
import { Banners } from "./banners";
import { ProductMarquee } from "./marquee";
import { mapsLink } from "./site";

const WhatsAppButton: FC<{ shop: ShopSettings; label: string }> = ({ shop, label }) => {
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

/** Opening card when no launch banner is running: big headline, newest product picture, two actions. */
const Opening: FC<{ shop: ShopSettings; picture: ProductSummary | undefined }> = ({ shop, picture }) => (
  <section class="wrap">
    <div class="opening">
      <div class="opening-text">
        <h1>{shop.tagline || shop.shopName}</h1>
        {shop.tagline && <p class="opening-sub">{shop.shopName}</p>}
        <p class="actions">
          <a class="btn btn-light" href="/products">
            Shop collection
          </a>
          <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
        </p>
      </div>
      {picture && (
        <a class="opening-pic" href={`/products/${picture.slug}`} aria-label={picture.name}>
          <img src={picture.imageSrc} alt={picture.imageAlt || picture.name} width={640} height={640} fetchpriority="high" decoding="async" />
        </a>
      )}
    </div>
  </section>
);

/** One large tile per category, showing a product from it. The first tile is the tall one. */
const Collections: FC<{ categories: Category[]; counts: Map<string, number>; products: ProductSummary[] }> = ({ categories, counts, products }) => (
  <section class="section">
    <div class="wrap">
      <h2 class="section-title center">Our collections</h2>
      <p class="section-sub center">Phones, tablets, TVs and accessories from Xiaomi.</p>
      <ul class="collections">
        {categories.map((c, i) => {
          const pic = products.find((p) => p.categorySlug === c.slug && p.imageSrc);
          return (
            <li class={i === 0 ? "coll-first" : undefined}>
              <a href={`/category/${c.slug}`}>
                <span class="coll-name">{c.name}</span>
                <span class="coll-count">{counts.get(c.slug) ?? 0} products</span>
                {pic && <img src={pic.imageSrc} alt="" width={480} height={480} loading="lazy" decoding="async" />}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

export const HomePage: FC<{ shop: ShopSettings; categories: Category[]; counts: Map<string, number>; products: ProductSummary[]; banners: StoreBanner[]; now: number }> = ({ shop, categories, counts, products, banners, now }) => {
  const address = formatAddress(shop);
  const tel = telHref(shop.phone);
  return (
    <>
      {banners.length > 0 ? (
        <>
          <h1 class="sr-only">{shop.shopName}</h1>
          <div class="wrap">
            <Banners banners={banners} shop={shop} now={now} />
          </div>
        </>
      ) : (
        <Opening shop={shop} picture={products.find((p) => p.imageSrc)} />
      )}

      <ProductMarquee products={products} />

      {categories.length > 0 && <Collections categories={categories} counts={counts} products={products} />}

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
