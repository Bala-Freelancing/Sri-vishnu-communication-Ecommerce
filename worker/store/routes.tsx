/** @jsxImportSource hono/jsx */
import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import { secureHeaders } from "hono/secure-headers";
import { formatRupees } from "../../shared/money";
import { activeBanners } from "../services/banners";
import { categoryCounts, getProductBySlug, listCategories, listProducts, publishedSlugs, type SortKey } from "../services/catalogue";
import { getShopSettings } from "../services/settings";
import type { AppEnv } from "../types";
import { Layout, type NavKey, type PageMeta } from "./Layout";
import { breadcrumbJsonLd, ProductPage, ProductsPage, productJsonLd } from "./catalogue-pages";
import { ContactPage, HomePage, NotFoundPage, ServerErrorPage } from "./pages";
import { siteInfo } from "./site";

/** Public pages may be cached briefly by browsers; admin edits show within a minute. */
const PAGE_CACHE = "public, max-age=60";

/** Fixed indexable pages for sitemap.xml; categories and products are added from the database. */
const SITEMAP_PATHS = ["/", "/products", "/contact"];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SORTS: SortKey[] = ["new", "price-low", "price-high"];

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

storeRoutes.get("/", async (c) => {
  const now = Date.now();
  const [categories, counts, latest, banners] = await Promise.all([
    listCategories(c.env.DB),
    categoryCounts(c.env.DB),
    listProducts(c.env.DB, { limit: 8 }),
    activeBanners(c.env.DB, now),
  ]);
  return renderPage(c, {
    active: "home",
    meta: (shop) => ({
      title: place(shop) ? `${shop.shopName} — Xiaomi showroom in ${place(shop)}` : shop.shopName,
      description: `${shop.tagline || "Xiaomi phones, TVs and accessories"}. Prices, stock and WhatsApp ordering from ${shop.shopName}.`,
      path: "/",
    }),
    body: (shop) => <HomePage shop={shop} categories={categories} counts={counts} latest={latest} banners={banners} now={now} />,
  });
});

async function listPage(c: Context<AppEnv>, categorySlug: string | undefined) {
  const categories = await listCategories(c.env.DB);
  const active = categorySlug ? (categories.find((x) => x.slug === categorySlug) ?? null) : null;
  if (categorySlug && !active) return storeNotFound(c);
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const sortParam = c.req.query("sort") as SortKey;
  const sort: SortKey = SORTS.includes(sortParam) ? sortParam : "new";
  const products = await listProducts(c.env.DB, { categorySlug: active?.slug, q, sort });
  const path = active ? `/category/${active.slug}` : "/products";
  return renderPage(c, {
    active: "products",
    meta: (shop) => ({
      title: active ? `${active.name} — ${shop.shopName}` : q ? `Search: ${q} — ${shop.shopName}` : `All products — ${shop.shopName}`,
      description: active
        ? `${active.blurb}. See prices and stock, and order on WhatsApp from ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}.`
        : `Xiaomi phones, tablets, Smart TVs and accessories with prices and stock at ${shop.shopName}.`,
      path,
      // Search results and re-sorted lists duplicate the plain list: keep them out of Google.
      noindex: q !== "" || sort !== "new",
    }),
    body: (shop) => <ProductsPage shop={shop} categories={categories} active={active} products={products} q={q} sort={sort} />,
  });
}

storeRoutes.get("/products", (c) => listPage(c, undefined));
storeRoutes.get("/category/:slug", (c) => (SLUG.test(c.req.param("slug")) ? listPage(c, c.req.param("slug")) : storeNotFound(c)));

storeRoutes.get("/products/:slug", async (c) => {
  const slug = c.req.param("slug");
  const product = SLUG.test(slug) ? await getProductBySlug(c.env.DB, slug) : null;
  if (!product) return storeNotFound(c);
  const site = siteInfo(c);
  const id = (v: string | undefined) => (v && /^\d{1,9}$/.test(v) ? Number(v) : undefined);
  const path = `/products/${product.slug}`;
  const url = `${site.origin}${path}`;
  const firstImage = product.images[0]?.src;
  return renderPage(c, {
    active: "products",
    meta: (shop) => {
      const from = product.variants.length ? Math.min(...product.variants.map((v) => v.pricePaise)) : 0;
      return {
        title: `${product.name} — price and availability | ${shop.shopName}`,
        description: product.tagline
          ? `${product.name}: ${product.tagline}.${from ? ` From ${formatRupees(from)}.` : ""} Order on WhatsApp from ${shop.shopName}.`
          : `${product.name}${from ? ` from ${formatRupees(from)}` : ""}. See versions, colours and stock, and order on WhatsApp from ${shop.shopName}.`,
        path,
        ogType: "product",
        image: firstImage ? (firstImage.startsWith("/") ? `${site.origin}${firstImage}` : firstImage) : undefined,
        jsonLd: [
          productJsonLd(product, site.origin, url),
          breadcrumbJsonLd(site.origin, [
            { name: "Products", path: "/products" },
            { name: product.category.name, path: `/category/${product.category.slug}` },
            { name: product.name, path },
          ]),
        ],
      };
    },
    body: (shop) => <ProductPage shop={shop} product={product} url={url} variantId={id(c.req.query("variant"))} colourId={id(c.req.query("colour"))} />,
  });
});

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

storeRoutes.get("/sitemap.xml", async (c) => {
  const site = siteInfo(c);
  const [categories, products] = await Promise.all([listCategories(c.env.DB), publishedSlugs(c.env.DB)]);
  const entries: { path: string; lastmod?: number }[] = [
    ...SITEMAP_PATHS.map((path) => ({ path })),
    ...categories.map((x) => ({ path: `/category/${x.slug}` })),
    ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt })),
  ];
  const urls = entries
    .map((e) => `  <url><loc>${site.origin}${e.path}</loc>${e.lastmod ? `<lastmod>${new Date(e.lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`)
    .join("\n");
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
