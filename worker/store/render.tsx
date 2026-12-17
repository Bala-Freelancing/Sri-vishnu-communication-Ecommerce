/** @jsxImportSource hono/jsx */
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Category } from "../../shared/catalogue";
import { secureHeaders } from "hono/secure-headers";
import { listCategories } from "../services/catalogue";
import { liveOffers } from "../services/offers";
import { getShopSettings } from "../services/settings";
import type { AppEnv } from "../types";
import { Layout, type NavKey, type PageMeta } from "./Layout";
import { OfferPopup } from "./offer";
import { NotFoundPage, ServerErrorPage } from "./pages";
import { siteInfo } from "./site";

/** Public pages may be cached briefly by browsers; admin edits show within a minute. */
const PAGE_CACHE = "public, max-age=60";

export const storeSecurityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'"],
    connectSrc: ["'self'"],
    // Only the Google map on the Contact page.
    frameSrc: ["https://www.google.com"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  strictTransportSecurity: "max-age=31536000; includeSubDomains",
  referrerPolicy: "strict-origin-when-cross-origin",
  permissionsPolicy: { camera: [], microphone: [], geolocation: [], payment: [] },
});

export type Shop = Awaited<ReturnType<typeof getShopSettings>>;

export interface PageSpec {
  meta: (shop: Shop) => PageMeta;
  active: NavKey | null;
  body: (shop: Shop) => Child;
  status?: 200 | 400 | 404 | 429;
  /** Per-visitor pages (orders): never cached. */
  noStore?: boolean;
  /** Categories the route already loaded, so the footer doesn't load them again. */
  categories?: Category[];
  /** No floating WhatsApp button (pages with forms). */
  noFloat?: boolean;
}

export async function renderPage(c: Context<AppEnv>, spec: PageSpec) {
  const status = spec.status ?? 200;
  // The offer pop-up rides on ordinary pages only, never on errors or a customer's own order page.
  const withOffer = status === 200 && !spec.noStore;
  const [shop, categories, offers] = await Promise.all([
    getShopSettings(c.env.DB),
    spec.categories ?? listCategories(c.env.DB),
    withOffer ? liveOffers(c.env.DB, Date.now()) : [],
  ]);
  const site = siteInfo(c);
  const meta = spec.meta(shop);
  c.header("Cache-Control", status === 200 && !spec.noStore ? PAGE_CACHE : "no-store");
  if (site.noindex || meta.noindex) c.header("X-Robots-Tag", "noindex");
  return c.html(
    <Layout meta={meta} shop={shop} site={site} active={spec.active} categories={categories} float={!spec.noFloat} popup={offers.length ? <OfferPopup offers={offers} shop={shop} /> : undefined}>
      {spec.body(shop)}
    </Layout>,
    status,
  );
}

export function storeNotFound(c: Context<AppEnv>) {
  return renderPage(c, {
    active: null,
    status: 404,
    meta: (shop) => ({ title: `Page not found — ${shop.shopName}`, description: "This page doesn't exist.", path: c.req.path, noindex: true }),
    body: () => <NotFoundPage />,
  });
}

export function storeServerError(c: Context<AppEnv>) {
  c.header("Cache-Control", "no-store");
  return c.html(<ServerErrorPage />, 500);
}
