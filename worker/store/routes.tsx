/** @jsxImportSource hono/jsx */
import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import { secureHeaders } from "hono/secure-headers";
import { getShopSettings } from "../services/settings";
import type { AppEnv } from "../types";
import { Layout, type NavKey, type PageMeta } from "./Layout";
import { ContactPage, HomePage, NotFoundPage, ServerErrorPage } from "./pages";
import { siteInfo } from "./site";

/** Public pages may be cached briefly by browsers; admin edits show within a minute. */
const PAGE_CACHE = "public, max-age=60";

/** Indexable pages, for sitemap.xml. Later modules add products. */
const SITEMAP_PATHS = ["/", "/contact"];

export const storeSecurityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'"],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  strictTransportSecurity: "max-age=31536000; includeSubDomains",
  referrerPolicy: "strict-origin-when-cross-origin",
  permissionsPolicy: { camera: [], microphone: [], geolocation: [], payment: [] },
});

type Shop = Awaited<ReturnType<typeof getShopSettings>>;

interface PageSpec {
  meta: (shop: Shop) => PageMeta;
  active: NavKey | null;
  body: (shop: Shop) => Child;
  status?: 200 | 404;
}

async function renderPage(c: Context<AppEnv>, spec: PageSpec) {
  const shop = await getShopSettings(c.env.DB);
  const site = siteInfo(c);
  const meta = spec.meta(shop);
  const status = spec.status ?? 200;
  c.header("Cache-Control", status === 200 ? PAGE_CACHE : "no-store");
  if (site.noindex || meta.noindex) c.header("X-Robots-Tag", "noindex");
  return c.html(
    <Layout meta={meta} shop={shop} site={site} active={spec.active}>
      {spec.body(shop)}
    </Layout>,
    status,
  );
}

const place = (shop: Shop) => [shop.city, shop.district].filter(Boolean).join(", ");

export const storeRoutes = new Hono<AppEnv>();

// Registered at "/" so it also covers the 404 page; the API and admin set their own headers.
storeRoutes.use("*", (c, next) => {
  const p = c.req.path;
  if (p === "/api" || p.startsWith("/api/") || p === "/admin" || p.startsWith("/admin/")) return next();
  return storeSecurityHeaders(c, next);
});

storeRoutes.get("/", (c) =>
  renderPage(c, {
    active: "home",
    meta: (shop) => ({
      title: place(shop) ? `${shop.shopName} — Xiaomi showroom in ${place(shop)}` : shop.shopName,
      description: `${shop.tagline || "Xiaomi phones, TVs and accessories"}. Prices, stock and WhatsApp ordering from ${shop.shopName}.`,
      path: "/",
    }),
    body: (shop) => <HomePage shop={shop} />,
  }),
);

storeRoutes.get("/contact", (c) =>
  renderPage(c, {
    active: "contact",
    meta: (shop) => ({
      title: `Contact & directions — ${shop.shopName}`,
      description: `Address, opening hours, phone and WhatsApp for ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}.`,
      path: "/contact",
    }),
    body: (shop) => <ContactPage shop={shop} />,
  }),
);

storeRoutes.get("/robots.txt", (c) => {
  const site = siteInfo(c);
  c.header("Cache-Control", "public, max-age=3600");
  const body = site.noindex
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${site.origin}/sitemap.xml\n`;
  return c.text(body);
});

storeRoutes.get("/sitemap.xml", (c) => {
  const site = siteInfo(c);
  const urls = SITEMAP_PATHS.map((p) => `  <url><loc>${site.origin}${p}</loc></url>`).join("\n");
  c.header("Cache-Control", "public, max-age=3600");
  c.header("Content-Type", "application/xml; charset=utf-8");
  return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});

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
