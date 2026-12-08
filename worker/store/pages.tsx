/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { Category, ProductSummary } from "../../shared/catalogue";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, type ShopSettings } from "../../shared/settings";
import { ChatIcon, enquiryText } from "./Layout";
import type { StoreBanner } from "../services/banners";
import { Banners } from "./banners";
import { ProductGrid } from "./catalogue-pages";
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

export const HomePage: FC<{ shop: ShopSettings; categories: Category[]; counts: Map<string, number>; latest: ProductSummary[]; banners: StoreBanner[]; now: number }> = ({ shop, categories, counts, latest, banners, now }) => (
  <>
    <Banners banners={banners} shop={shop} now={now} />
    <section class="hero">
      <div class="wrap">
        <h1>{shop.shopName}</h1>
        {shop.tagline && <p class="lead">{shop.tagline}</p>}
        <div class="actions">
          <a class="btn btn-primary" href="/products">
            Shop all products
          </a>
          <WhatsAppButton shop={shop} label="Chat on WhatsApp" />
        </div>
      </div>
    </section>

    <section class="block-home">
      <div class="wrap">
        <h2>Shop by category.</h2>
        <ul class="tiles">
          {categories.map((c) => (
            <li>
              <a href={`/category/${c.slug}`}>
                <strong>{c.name}</strong>
                <span>{c.blurb}</span>
                <small>{counts.get(c.slug) ?? 0} products ›</small>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>

    {latest.length > 0 && (
      <section class="band band-left">
        <div class="wrap">
          <h2>The latest.</h2>
          <ProductGrid products={latest} />
          <p>
            <a class="link" href="/products">
              See all products ›
            </a>
          </p>
        </div>
      </section>
    )}

    <section class="block-home">
      <div class="wrap center">
        <h2>Visit us{shop.city ? ` in ${shop.city}` : ""}.</h2>
        <VisitDetails shop={shop} />
        <p>
          <a class="link" href={mapsLink(shop)} rel="noopener" target="_blank">
            Get directions ›
          </a>
        </p>
      </div>
    </section>
  </>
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
