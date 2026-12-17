/** @jsxImportSource hono/jsx */
import type { Child, FC } from "hono/jsx";
import { raw } from "hono/html";
import type { Category } from "../../shared/catalogue";
import { telHref, whatsAppLink, whatsAppNumber } from "../../shared/india";
import { formatAddress, type ShopSettings } from "../../shared/settings";
import { jsonLdText, localBusinessJsonLd, type SiteInfo } from "./site";
import { ContactIcon } from "./icons";

/** Bump when public/static/store.css changes, so browsers fetch the new file. */
export const STORE_ASSET_VERSION = "32";

export type NavKey = "home" | "products" | "about" | "contact" | "cart";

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
  { key: "about", label: "About", href: "/about" },
  { key: "contact", label: "Contact", href: "/contact" },
];

export const ChatIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2z" />
  </svg>
);

/** The WhatsApp number as people write it ("99436 97694"), when it is not the same as the phone. */
export function whatsAppDisplay(shop: ShopSettings): string {
  const ten = whatsAppNumber(shop.whatsappNumber)?.slice(2) ?? "";
  return ten && !shop.phone.replace(/\D/g, "").endsWith(ten) ? `${ten.slice(0, 5)} ${ten.slice(5)}` : "";
}

/** Default text for a general WhatsApp enquiry. */
export const enquiryText = (shop: ShopSettings) => `Hi ${shop.shopName}, I have a question.`;

interface LayoutProps {
  meta: PageMeta;
  shop: ShopSettings;
  site: SiteInfo;
  active: NavKey | null;
  /** Categories for the footer's Shop column. */
  categories: Category[];
  /** Today's offer pop-up, drawn after the page when one is live. */
  popup?: Child;
  /** The floating WhatsApp button; off on pages with forms, which have their own WhatsApp step. */
  float?: boolean;
  children: Child;
}

export const Layout: FC<LayoutProps> = ({ meta, shop, site, active, categories, popup, float = true, children }) => {
  const canonical = `${site.origin}${meta.path}`;
  const noindex = site.noindex || meta.noindex === true;
  const whatsapp = whatsAppLink(shop.whatsappNumber, enquiryText(shop));
  const tel = telHref(shop.phone);
  const address = formatAddress(shop);
  // Both shop numbers in the top strip; the WhatsApp one only when it differs from the phone.
  const waShown = whatsAppDisplay(shop);
  // Each number is its own link, so either can be tapped to call.
  const numbers = [shop.phone, waShown].filter(Boolean).map((n) => ({ text: n, href: telHref(n) }));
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
          <meta name="theme-color" content="#083a53" />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="preload" href="/static/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
          <link rel="preload" href="/static/fonts/cinzel-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
          <link rel="stylesheet" href={`/static/store.css?v=${STORE_ASSET_VERSION}`} />
          <script src={`/static/cart.js?v=${STORE_ASSET_VERSION}`} defer />
          {[localBusinessJsonLd(shop, site.origin), ...(meta.jsonLd ?? [])].map((data) => (
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />
          ))}
        </head>
        <body>
          <a class="skip" href="#main">Skip to content</a>
          <div class="topbar">
            <div class="topbar-in">
              {numbers.length ? (
                <p>
                  <span class="topbar-label">Call us: </span>
                  {numbers.map((n, i) => (
                    <>
                      {i > 0 && ", "}
                      {n.href ? <a href={n.href}>{n.text}</a> : n.text}
                    </>
                  ))}
                </p>
              ) : (
                <p>{shop.openingHours ? `Open ${shop.openingHours}` : shop.shopName}</p>
              )}
              <a href="/contact" aria-label="Our showroom: address and directions">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
                <span class="topbar-long">Our showroom</span>
                <span class="topbar-short" aria-hidden="true">
                  Showroom
                </span>
              </a>
            </div>
          </div>
          <header class="hdr">
            <div class="hdr-in">
              <nav aria-label="Main" class="nav">
                {/* Shop opens a menu of every category; it is a plain <details>, so it works without JavaScript. */}
                <details class="nav-shop">
                  <summary aria-current={active === "products" ? "page" : undefined}>Shop</summary>
                  <div class="nav-panel">
                    <ul>
                      <li>
                        <a href="/products">All products</a>
                      </li>
                      {categories.map((c) => (
                        <li>
                          <a href={`/category/${c.slug}`}>{c.name}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
                {NAV.filter((n) => n.key !== "products").map((n) => (
                  <a href={n.href} aria-current={n.key === active ? "page" : undefined}>
                    {n.label}
                  </a>
                ))}
              </nav>
              <a class="brand" href="/" aria-current={active === "home" ? "page" : undefined}>
                <img src="/static/logo-eagle.png" alt="" width={57} height={36} />
                <span class="brand-text">
                  <span class="brand-name">{shop.shopName}</span>
                  <span class="brand-promise">A brand is a promise</span>
                </span>
              </a>
              <div class="hdr-tools">
                <form class="hdr-find" method="get" action="/search" role="search">
                  <label class="sr" for="hdr-q">
                    Search products
                  </label>
                  <input id="hdr-q" name="q" type="search" placeholder="Search phones, TVs, brands" maxlength={60} autocomplete="off" />
                  <button type="submit" aria-label="Search">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                  </button>
                </form>
                <a class="hdr-icon hdr-search" href="/search" aria-label="Search products">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                </a>
                {/* The count is filled in by cart.js from this browser's saved cart. */}
                <a class="hdr-icon hdr-cart" href="/cart" aria-label="Cart" aria-current={active === "cart" ? "page" : undefined}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 4h2l2.2 11h11.3L21 7H6.3" />
                    <circle cx="9" cy="19.5" r="1.3" />
                    <circle cx="17" cy="19.5" r="1.3" />
                  </svg>
                  <span class="cart-count" data-cart-count hidden></span>
                </a>
              </div>
            </div>
          </header>

          <main id="main">{children}</main>

          <footer class="ftr">
            <div class="ftr-in">
              <div class="ftr-brand">
                <p class="ftr-name">{shop.shopName}</p>
                <p>{shop.tagline || "Phones and home appliances from leading brands."}</p>
              </div>
              <nav aria-label="Shop" class="ftr-col">
                <h2>Shop</h2>
                <a href="/products">All products</a>
                {categories.slice(0, 5).map((c) => (
                  <a href={`/category/${c.slug}`}>{c.name}</a>
                ))}
                <a href="/pre-book">Pre-book a launch</a>
              </nav>
              <nav aria-label="Information" class="ftr-col">
                <h2>Information</h2>
                <a href="/about">About us</a>
                <a href="/shipping">Delivery &amp; pickup</a>
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
                <a href="/contact">Contact &amp; directions</a>
              </nav>
              <div class="ftr-col">
                <h2>Visit</h2>
                {address && <p>{address}</p>}
                {shop.openingHours && <p>Open {shop.openingHours}</p>}
              </div>
              <div class="ftr-col">
                <h2>Talk to us</h2>
                {tel && (
                  <a class="ftr-contact" href={tel}>
                    <ContactIcon kind="phone" />
                    {shop.phone}
                  </a>
                )}
                {waShown && (
                  <a class="ftr-contact" href={telHref(waShown)}>
                    <ContactIcon kind="phone" />
                    {waShown}
                  </a>
                )}
                {whatsapp && (
                  <a class="ftr-contact" href={whatsapp} rel="noopener" target="_blank">
                    <ContactIcon kind="whatsapp" />
                    WhatsApp
                  </a>
                )}
                {shop.email && (
                  <a class="ftr-contact" href={`mailto:${shop.email}`} title={shop.email}>
                    <ContactIcon kind="email" />
                    Email
                  </a>
                )}
                {shop.instagramUrl && (
                  <a class="ftr-contact" href={shop.instagramUrl} rel="noopener" target="_blank">
                    <ContactIcon kind="instagram" />
                    Instagram
                  </a>
                )}
                {shop.facebookUrl && (
                  <a class="ftr-contact" href={shop.facebookUrl} rel="noopener" target="_blank">
                    <ContactIcon kind="facebook" />
                    Facebook
                  </a>
                )}
                {shop.xUrl && (
                  <a class="ftr-contact" href={shop.xUrl} rel="noopener" target="_blank">
                    <ContactIcon kind="x" />
                    X (Twitter)
                  </a>
                )}
              </div>
            </div>
            <div class="ftr-base">
              © {year} {shop.shopName}
            </div>
          </footer>

          {whatsapp && float && (
            <a class="wa-float" data-wa-float href={whatsapp} rel="noopener" target="_blank" aria-label={`Chat with ${shop.shopName} on WhatsApp`}>
              <ChatIcon size={26} />
            </a>
          )}
          {popup}
        </body>
      </html>
    </>
  );
};
