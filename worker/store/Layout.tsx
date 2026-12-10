/** @jsxImportSource hono/jsx */
import type { Child, FC } from "hono/jsx";
import { raw } from "hono/html";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatAddress, type ShopSettings } from "../../shared/settings";
import { jsonLdText, localBusinessJsonLd, type SiteInfo } from "./site";

/** Bump when public/static/store.css changes, so browsers fetch the new file. */
export const STORE_ASSET_VERSION = "7";

export type NavKey = "home" | "products" | "contact";

export interface PageMeta {
  title: string;
  description: string;
  /** Path of this page, used for its canonical link. */
  path: string;
  noindex?: boolean;
  /** Absolute address of a picture for link previews (WhatsApp, Google). */
  image?: string | undefined;
  /** Open Graph type; "product" for product pages. */
  ogType?: "website" | "product";
  /** Extra schema.org data for this page (Product, BreadcrumbList...). */
  jsonLd?: Record<string, unknown>[];
}

// The shop name (top centre) is the link home.
const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: "products", label: "Shop", href: "/products" },
  { key: "contact", label: "Contact", href: "/contact" },
];

export const ChatIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2z" />
  </svg>
);

/** Default text for a general WhatsApp enquiry. */
export const enquiryText = (shop: ShopSettings) => `Hi ${shop.shopName}, I have a question.`;

interface LayoutProps {
  meta: PageMeta;
  shop: ShopSettings;
  site: SiteInfo;
  active: NavKey | null;
  children: Child;
}

export const Layout: FC<LayoutProps> = ({ meta, shop, site, active, children }) => {
  const canonical = `${site.origin}${meta.path}`;
  const noindex = site.noindex || meta.noindex === true;
  const whatsapp = whatsAppLink(shop.whatsappNumber, enquiryText(shop));
  const tel = telHref(shop.phone);
  const address = formatAddress(shop);
  const year = new Date(Date.now() + 5.5 * 3600_000).getUTCFullYear(); // IST

  return (
    <>
      {raw("<!doctype html>")}
      <html lang="en-IN">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{meta.title}</title>
          <meta name="description" content={meta.description} />
          {noindex ? <meta name="robots" content="noindex, nofollow" /> : <link rel="canonical" href={canonical} />}
          <meta property="og:type" content={meta.ogType ?? "website"} />
          <meta property="og:site_name" content={shop.shopName} />
          <meta property="og:locale" content="en_IN" />
          <meta property="og:title" content={meta.title} />
          <meta property="og:description" content={meta.description} />
          <meta property="og:url" content={canonical} />
          {meta.image && <meta property="og:image" content={meta.image} />}
          <meta name="twitter:card" content={meta.image ? "summary_large_image" : "summary"} />
          <meta name="theme-color" content="#ffffff" />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="preload" href="/static/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
          <link rel="stylesheet" href={`/static/store.css?v=${STORE_ASSET_VERSION}`} />
          {[localBusinessJsonLd(shop, site.origin), ...(meta.jsonLd ?? [])].map((data) => (
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />
          ))}
        </head>
        <body>
          <a class="skip" href="#main">Skip to content</a>
          <header class="hdr">
            <div class="hdr-in">
              <nav aria-label="Main" class="nav">
                {NAV.map((n) => (
                  <a href={n.href} aria-current={n.key === active ? "page" : undefined}>
                    {n.label}
                  </a>
                ))}
              </nav>
              <a class="brand" href="/" aria-current={active === "home" ? "page" : undefined}>
                {shop.shopName}
              </a>
              <form class="hdr-search" action="/products" method="get" role="search">
                <input type="search" name="q" placeholder="Search products" aria-label="Search products" maxlength={60} autocomplete="off" />
              </form>
            </div>
          </header>

          <main id="main">{children}</main>

          <footer class="ftr">
            <div class="ftr-in">
              <div class="ftr-brand">
                <p class="ftr-name">{shop.shopName}</p>
                {shop.tagline && <p>{shop.tagline}</p>}
              </div>
              <nav aria-label="Footer" class="ftr-col">
                <h2>Shop</h2>
                <a href="/products">All products</a>
                <a href="/contact">Contact &amp; directions</a>
              </nav>
              <div class="ftr-col">
                <h2>Visit</h2>
                {address && <p>{address}</p>}
                {shop.openingHours && <p>Open {shop.openingHours}</p>}
              </div>
              <div class="ftr-col">
                <h2>Talk to us</h2>
                {tel && <a href={tel}>{shop.phone}</a>}
                {whatsapp && (
                  <a href={whatsapp} rel="noopener" target="_blank">
                    WhatsApp
                  </a>
                )}
                {shop.email && <a href={`mailto:${shop.email}`}>{shop.email}</a>}
              </div>
            </div>
            <div class="ftr-base">
              © {year} {shop.shopName}
            </div>
          </footer>

          {whatsapp && (
            <a class="wa-float" href={whatsapp} rel="noopener" target="_blank" aria-label={`Chat with ${shop.shopName} on WhatsApp`}>
              <ChatIcon size={26} />
            </a>
          )}
        </body>
      </html>
    </>
  );
};
