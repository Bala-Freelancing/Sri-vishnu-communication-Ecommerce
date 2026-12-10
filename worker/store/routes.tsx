/** @jsxImportSource hono/jsx */
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Child } from "hono/jsx";
import { secureHeaders } from "hono/secure-headers";
import { formatRupees } from "../../shared/money";
import { orderInputSchema } from "../../shared/orders";
import { AppError } from "../lib/errors";
import { clientIp } from "../lib/request";
import { sameOriginOnly } from "../middleware";
import { createOrder, getOrderByToken, ipHash, previewLine } from "../services/orders";
import { activeBanners } from "../services/banners";
import { categoryCounts, getProductBySlug, listCategories, listProducts, publishedSlugs, type SortKey } from "../services/catalogue";
import { getShopSettings } from "../services/settings";
import type { AppEnv } from "../types";
import { Layout, type NavKey, type PageMeta } from "./Layout";
import { breadcrumbJsonLd, ProductPage, ProductsPage, productJsonLd } from "./catalogue-pages";
import { MARQUEE_LIMIT } from "./marquee";
import { OrderDonePage, OrderFormPage, type OrderFormValues } from "./order-pages";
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
  status?: 200 | 400 | 404 | 429;
  /** Per-visitor pages (orders): never cached. */
  noStore?: boolean;
}

async function renderPage(c: Context<AppEnv>, spec: PageSpec) {
  const shop = await getShopSettings(c.env.DB);
  const site = siteInfo(c);
  const meta = spec.meta(shop);
  const status = spec.status ?? 200;
  c.header("Cache-Control", status === 200 && !spec.noStore ? PAGE_CACHE : "no-store");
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
  const [categories, counts, products, banners] = await Promise.all([
    listCategories(c.env.DB),
    categoryCounts(c.env.DB),
    listProducts(c.env.DB, { limit: MARQUEE_LIMIT }),
    activeBanners(c.env.DB, now),
  ]);
  return renderPage(c, {
    active: "home",
    meta: (shop) => ({
      title: place(shop) ? `${shop.shopName} — Xiaomi showroom in ${place(shop)}` : shop.shopName,
      description: `${shop.tagline || "Xiaomi phones, TVs and accessories"}. Prices, stock and WhatsApp ordering from ${shop.shopName}.`,
      path: "/",
    }),
    body: (shop) => <HomePage shop={shop} categories={categories} counts={counts} products={products} banners={banners} now={now} />,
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

// ---- Orders: the form, saving it, and the confirmation page ----
// Order pages are per visitor (a fresh uid in every form), so they are never cached or indexed.
const UID = /^[A-Za-z0-9-]{16,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const positiveId = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);

async function orderForm(c: Context<AppEnv>, variantId: number | null, colourId: number | null, values: OrderFormValues, errors: Record<string, string>, status: 200 | 400 | 429 = 200) {
  const line = variantId ? await previewLine(c.env.DB, variantId, colourId) : null;
  if (!line) return storeNotFound(c);
  return renderPage(c, {
    active: "products",
    noStore: true,
    status,
    meta: (shop) => ({ title: `Place your order — ${shop.shopName}`, description: `Order ${line.productName} from ${shop.shopName}.`, path: "/order", noindex: true }),
    body: () => <OrderFormPage line={line} values={values} errors={errors} />,
  });
}

storeRoutes.get("/order", (c) =>
  orderForm(c, positiveId(c.req.query("variant")), positiveId(c.req.query("colour")), { uid: crypto.randomUUID(), qty: 1, name: "", phone: "", note: "" }, {}),
);

storeRoutes.post("/order", sameOriginOnly, bodyLimit({ maxSize: 8 * 1024, onError: () => { throw new AppError(413, "PAYLOAD_TOO_LARGE", "The request is too large."); } }), async (c) => {
  const body = await c.req.parseBody();
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
  // A filled honeypot is a bot: answer as if it worked, save nothing.
  if (text("website") !== "") return c.redirect("/", 303);
  const uid = text("uid");
  const variantId = positiveId(text("variant"));
  const colourId = positiveId(text("colour"));
  const qty = Number(text("qty"));
  const values: OrderFormValues = { uid: UID.test(uid) ? uid : crypto.randomUUID(), qty, name: text("name"), phone: text("phone"), note: text("note") };
  const parsed = orderInputSchema.safeParse({ name: values.name, phone: values.phone, note: values.note, lines: [{ variantId, colourId, qty }] });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "lines" ? (issue.path[2] === "qty" ? "qty" : "form") : String(issue.path[0]);
      errors[key] ??= issue.message;
    }
    return orderForm(c, variantId, colourId, values, errors, 400);
  }
  try {
    const { token } = await createOrder(c.env.DB, parsed.data, values.uid, await ipHash(clientIp(c)), Date.now());
    return c.redirect(`/order/${token}`, 303);
  } catch (err) {
    if (err instanceof AppError && (err.status === 400 || err.status === 429)) {
      return orderForm(c, variantId, colourId, values, { form: err.message }, err.status);
    }
    throw err;
  }
});

storeRoutes.get("/order/:token", async (c) => {
  const token = c.req.param("token");
  const order = TOKEN.test(token) ? await getOrderByToken(c.env.DB, token) : null;
  if (!order) return storeNotFound(c);
  return renderPage(c, {
    active: null,
    noStore: true,
    meta: (shop) => ({ title: `Order #${order.number} — ${shop.shopName}`, description: `Your order with ${shop.shopName}.`, path: `/order/${token}`, noindex: true }),
    body: (shop) => <OrderDonePage shop={shop} order={order} />,
  });
});

storeRoutes.get("/robots.txt", (c) => {
  const site = siteInfo(c);
  c.header("Cache-Control", "public, max-age=3600");
  const body = site.noindex
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /order\n\nSitemap: ${site.origin}/sitemap.xml\n`;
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
