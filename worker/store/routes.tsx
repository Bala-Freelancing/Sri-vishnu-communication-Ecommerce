/** @jsxImportSource hono/jsx */
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { bookingInputSchema } from "../../shared/bookings";
import { categoryTypes, COLLECTIONS, PRICE_RANGES, type ListFilters } from "../../shared/catalogue";
import { cartToOrderLines, parseCart, type CartLine } from "../../shared/cart";
import { formatRupees } from "../../shared/money";
import { orderInputSchema } from "../../shared/orders";
import { AppError } from "../lib/errors";
import { clientIp } from "../lib/request";
import { sameOriginOnly } from "../middleware";
import { createBooking, getBookingByToken } from "../services/bookings";
import { previewCart } from "../services/cart";
import { activeBanners } from "../services/banners";
import { liveHeroSlides } from "../services/hero";
import { categoryCounts, findBrand, getProductBySlug, listBrands, listCategories, listProductPage, listProducts, newArrivals, publishedSlugs, type ProductListPage, type SortKey } from "../services/catalogue";
import { NEW_ARRIVALS } from "../../shared/home";
import { createOrder, getOrderByToken, ipHash, previewLine } from "../services/orders";
import type { AppEnv } from "../types";
import { BookingDonePage, PreBookPage, type BookingFormValues } from "./booking-pages";
import { CartPage, type CartFormValues } from "./cart-pages";
import { breadcrumbJsonLd, PAGE_SIZE, ProductPage, ProductsPage, productJsonLd, type ProductsPageProps } from "./catalogue-pages";
import { INFO_UPDATED, privacyText, shippingText, termsText, type InfoText } from "./info";
import { OrderDonePage, OrderFormPage, type OrderFormValues } from "./order-pages";
import { AboutPage, ContactPage, HomePage, InfoPage } from "./pages";
import { renderPage, storeNotFound, storeSecurityHeaders, type Shop } from "./render";
import { siteInfo } from "./site";

export { storeNotFound, storeServerError, storeSecurityHeaders } from "./render";

/** Fixed indexable pages for sitemap.xml; categories, brands and products are added from the database. */
const SITEMAP_PATHS = ["/", "/products", "/about", "/contact", "/pre-book", "/shipping", "/privacy", "/terms"];

/** How many products the home page shows under "New arrivals". */

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SORTS: SortKey[] = ["new", "price-low", "price-high"];
const UID = /^[A-Za-z0-9-]{16,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const positiveId = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);

/** Public forms are small; anything bigger is not a person filling them in. */
const smallBody = bodyLimit({
  maxSize: 8 * 1024,
  onError: () => {
    throw new AppError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
  },
});

const place = (shop: Shop) => [shop.city, shop.district].filter(Boolean).join(", ");

export const storeRoutes = new Hono<AppEnv>();

// Registered at "/" so it also covers the 404 page; the API and admin set their own headers.
storeRoutes.use("*", (c, next) => {
  const p = c.req.path;
  if (p === "/api" || p.startsWith("/api/") || p === "/admin" || p.startsWith("/admin/")) return next();
  return storeSecurityHeaders(c, next);
});

// ---- Home ----

storeRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const now = Date.now();
  const [categories, counts, products, brands, hero, promos] = await Promise.all([
    listCategories(db),
    categoryCounts(db),
    newArrivals(db, NEW_ARRIVALS),
    listBrands(db),
    liveHeroSlides(db, now),
    activeBanners(db, now),
  ]);
  return renderPage(c, {
    active: "home",
    categories,
    meta: (shop) => ({
      title: place(shop) ? `${shop.shopName} — mobiles & home appliances in ${place(shop)}` : `${shop.shopName} — mobiles & home appliances`,
      description: `${shop.tagline || "Phones, TVs and home appliances from leading brands"}. Prices, stock, cart and WhatsApp ordering from ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}.`,
      path: "/",
    }),
    body: (shop) => <HomePage shop={shop} counts={counts} products={products} brands={brands} hero={hero} promo={promos[0] ?? null} />,
  });
});

// ---- Product lists: all, category, brand, search ----

async function listPage(c: Context<AppEnv>, kind: ProductsPageProps["kind"], slug?: string) {
  const db = c.env.DB;
  const [categories, brands] = await Promise.all([listCategories(db), listBrands(db)]);
  const category = kind === "category" ? (categories.find((x) => x.slug === slug) ?? null) : null;
  const brand = kind === "brand" && slug ? await findBrand(db, slug) : null;
  // Only groups of several categories have a page of their own; a single one is its category page.
  const collection = kind === "collection" ? (COLLECTIONS.find((x) => x.slug === slug && x.categories.length > 1) ?? null) : null;
  // A collection that is now a single category (old links to /collections/wearables) moves to its category.
  const single = kind === "collection" && !collection ? COLLECTIONS.find((x) => x.slug === slug) : undefined;
  if (single) return c.redirect(`/category/${single.categories[0]}`, 301);
  if ((kind === "category" && !category) || (kind === "brand" && !brand) || (kind === "collection" && !collection)) return storeNotFound(c);
  // A kind of product inside the category (Audio, Smartwatches, Air fryers); an unknown one is ignored.
  const type = category ? (categoryTypes(category.slug).find((t) => t.slug === c.req.query("type")) ?? null) : null;
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const sortParam = c.req.query("sort") as SortKey;
  const sort: SortKey = SORTS.includes(sortParam) ? sortParam : "new";
  // Filters from the address; unknown values are ignored. A brand page has no brand filter.
  const brandParam = c.req.query("brand") ?? "";
  const filters: ListFilters = {
    brand: !brand && /^[a-z0-9-]{1,40}$/.test(brandParam) ? brandParam : null,
    price: PRICE_RANGES.find((r) => r.key === c.req.query("price")) ?? null,
    inStock: c.req.query("stock") === "in",
  };
  // A page past the end is a 404 (below); 1000 pages of 24 is far past any list this shop will have.
  const pageNo = Math.min(Math.max(Math.floor(Number(c.req.query("page"))) || 1, 1), 1000);
  // Filtering, counting, sorting and paging happen in the database. An empty search shows nothing
  // rather than the whole catalogue.
  const list: ProductListPage =
    kind === "search" && !q
      ? { products: [], total: 0, brands: [], prices: new Map(), inStock: 0, unfiltered: 0 }
      : await listProductPage(db, { categorySlug: category?.slug, categorySlugs: collection?.categories, brandNames: brand?.names, q, sort, kind: type?.slug }, filters, PAGE_SIZE, (pageNo - 1) * PAGE_SIZE);
  if (pageNo > 1 && list.products.length === 0) return storeNotFound(c);
  const filtered = filters.brand !== null || filters.price !== null || filters.inStock;
  const base = category ? `/category/${category.slug}` : brand ? `/brands/${brand.slug}` : collection ? `/collections/${collection.slug}` : kind === "search" ? "/search" : "/products";
  const inCollection = collection ? categories.filter((x) => (collection.categories as readonly string[]).includes(x.slug)) : [];
  return renderPage(c, {
    active: "products",
    categories,
    meta: (shop) => ({
      title: type
        ? `${type.name} — ${shop.shopName}`
        : category
        ? `${category.name} — ${shop.shopName}`
        : collection
          ? `${collection.name} — ${shop.shopName}`
        : brand
          ? `${brand.name} — prices and stock | ${shop.shopName}`
          : kind === "search"
            ? `Search${q ? `: ${q}` : ""} — ${shop.shopName}`
            : `All products — ${shop.shopName}`,
      description: type
        ? `${type.name} in ${category!.name.toLowerCase()} with prices at ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}. Order on WhatsApp.`
        : category
        ? `${category.blurb}. See prices and stock, and order on WhatsApp from ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}.`
        : collection
          ? `${inCollection.map((x) => x.name).join(", ")} with prices and stock at ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}. Order on WhatsApp.`
        : brand
          ? `${brand.name} products with prices and stock at ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}. Order on WhatsApp.`
          : `Phones, TVs and home appliances from leading brands, with prices and stock at ${shop.shopName}.`,
      // Each page of a plain list is its own canonical page; filtered and re-sorted ones are not indexed.
      path: (() => {
        const params = new URLSearchParams();
        if (type) params.set("type", type.slug);
        if (pageNo > 1) params.set("page", String(pageNo));
        const qs = params.toString();
        return qs ? `${base}?${qs}` : base;
      })(),
      noindex: kind === "search" || q !== "" || sort !== "new" || filtered,
    }),
    body: (shop) => <ProductsPage shop={shop} categories={categories} brands={brands} kind={kind} category={category} brand={brand} collection={collection} inCollection={inCollection} list={list} filters={filters} page={pageNo} q={q} sort={sort} base={base} type={type} />,
  });
}

const slugged = (kind: "category" | "brand" | "collection") => (c: Context<AppEnv>) => (SLUG.test(c.req.param("slug") ?? "") ? listPage(c, kind, c.req.param("slug")) : storeNotFound(c));

storeRoutes.get("/products", (c) => listPage(c, "all"));
storeRoutes.get("/search", (c) => listPage(c, "search"));
storeRoutes.get("/category/:slug", slugged("category"));
storeRoutes.get("/brands/:slug", slugged("brand"));
storeRoutes.get("/collections/:slug", slugged("collection"));

// ---- Product page ----

storeRoutes.get("/products/:slug", async (c) => {
  const slug = c.req.param("slug");
  const product = SLUG.test(slug) ? await getProductBySlug(c.env.DB, slug) : null;
  if (!product) {
    // A product whose address changed: the old one moves permanently to the new one, keeping the query.
    const moved = SLUG.test(slug)
      ? await c.env.DB.prepare("SELECT p.slug FROM product_redirects r JOIN products p ON p.id = r.product_id WHERE r.old_slug = ?1 AND p.status = 'published'").bind(slug).first<{ slug: string }>()
      : null;
    if (moved) return c.redirect(`/products/${moved.slug}${new URL(c.req.url).search}`, 301);
    return storeNotFound(c);
  }
  const site = siteInfo(c);
  const id = (v: string | undefined) => (v && /^\d{1,9}$/.test(v) ? Number(v) : undefined);
  const path = `/products/${product.slug}`;
  const url = `${site.origin}${path}`;
  const firstImage = product.images[0]?.src;
  // Related: the same category, the same brand first, never the product itself.
  const sameCategory = await listProducts(c.env.DB, { categorySlug: product.category.slug, limit: 24 });
  const related = sameCategory
    .filter((p) => p.id !== product.id)
    .sort((a, b) => Number(b.brand === product.brand.trim()) - Number(a.brand === product.brand.trim()))
    .slice(0, 4);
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
    body: (shop) => <ProductPage shop={shop} product={product} url={url} variantId={id(c.req.query("variant"))} colourId={id(c.req.query("colour"))} related={related} />,
  });
});

// ---- Fixed pages ----

storeRoutes.get("/contact", (c) =>
  renderPage(c, {
    active: "contact",
    noFloat: true,
    meta: (shop) => ({
      title: `Contact & directions — ${shop.shopName}`,
      description: `Address, opening hours, phone and WhatsApp for ${shop.shopName}${shop.city ? `, ${shop.city}` : ""}.`,
      path: "/contact",
    }),
    body: (shop) => <ContactPage shop={shop} />,
  }),
);

storeRoutes.get("/about", async (c) => {
  const [categories, brands] = await Promise.all([listCategories(c.env.DB), listBrands(c.env.DB)]);
  return renderPage(c, {
    active: "about",
    categories,
    meta: (shop) => ({
      title: `About us — ${shop.shopName}`,
      description: `${shop.shopName} is a mobile and home appliance showroom${shop.city ? ` in ${shop.city}` : ""}. What we sell, the brands we stock, and how ordering works.`,
      path: "/about",
    }),
    body: (shop) => <AboutPage shop={shop} categories={categories} brands={brands} />,
  });
});

function infoRoute(path: string, text: (shop: Shop) => InfoText) {
  storeRoutes.get(path, (c) =>
    renderPage(c, {
      active: null,
      meta: (shop) => ({ title: `${text(shop).title} — ${shop.shopName}`, description: text(shop).description, path }),
      body: (shop) => {
        const t = text(shop);
        return <InfoPage title={t.title} intro={t.intro} updated={INFO_UPDATED} sections={t.sections} />;
      },
    }),
  );
}
infoRoute("/privacy", privacyText);
infoRoute("/terms", termsText);
infoRoute("/shipping", shippingText);

// ---- Cart ----
// The cart is kept in the browser. These pages are per visitor: never cached or indexed.

/** Priced cart lines for cart.js. ?l=variant.colour.qty,... (colour 0 = none). Prices come from the database. */
storeRoutes.get("/cart/data", async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex");
  const raw = (c.req.query("l") ?? "").slice(0, 600);
  const lines: CartLine[] = [];
  for (const part of raw.split(",").filter(Boolean)) {
    const m = /^(\d{1,9})\.(\d{1,9})\.(\d{1,2})$/.exec(part);
    if (!m) return c.json({ error: { code: "BAD_CART", message: "The cart could not be read." } }, 400);
    lines.push({ v: Number(m[1]), c: Number(m[2]) || null, q: Number(m[3]) });
  }
  const cart = parseCart(JSON.stringify(lines));
  if (!cart) return c.json(lines.length ? { error: { code: "BAD_CART", message: "The cart could not be read." } } : { lines: [], totalText: formatRupees(0) }, lines.length ? 400 : 200);
  return c.json(await previewCart(c.env.DB, cart));
});

async function cartPage(c: Context<AppEnv>, values: CartFormValues, errors: Record<string, string>, status: 200 | 400 | 429 = 200) {
  const cart = parseCart(values.cart);
  const preview = cart ? await previewCart(c.env.DB, cart) : null;
  return renderPage(c, {
    active: "cart",
    noFloat: true,
    noStore: true,
    status,
    meta: (shop) => ({ title: `Your cart — ${shop.shopName}`, description: `Your cart at ${shop.shopName}.`, path: "/cart", noindex: true }),
    body: () => <CartPage values={values} errors={errors} preview={preview} />,
  });
}

storeRoutes.get("/cart", (c) => cartPage(c, { uid: crypto.randomUUID(), name: "", phone: "", note: "", fulfilment: "pickup", cart: "" }, {}));

// ---- Orders: the single-item form, saving an order (single item or cart), and the confirmation page ----

async function orderForm(c: Context<AppEnv>, variantId: number | null, colourId: number | null, values: OrderFormValues, errors: Record<string, string>, status: 200 | 400 | 429 = 200) {
  const line = variantId ? await previewLine(c.env.DB, variantId, colourId) : null;
  if (!line) return storeNotFound(c);
  return renderPage(c, {
    active: "products",
    noFloat: true,
    noStore: true,
    status,
    meta: (shop) => ({ title: `Request this order — ${shop.shopName}`, description: `Send an order request for ${line.productName} to ${shop.shopName}.`, path: "/order", noindex: true }),
    body: () => <OrderFormPage line={line} values={values} errors={errors} />,
  });
}

storeRoutes.get("/order", (c) =>
  // The quantity chosen on the product page; the form keeps it within the stock and the order limit.
  orderForm(c, positiveId(c.req.query("variant")), positiveId(c.req.query("colour")), { uid: crypto.randomUUID(), qty: positiveId(c.req.query("qty")) ?? 1, name: "", phone: "", note: "", fulfilment: "pickup" }, {}),
);

/** Field errors from a failed order validation, keyed the way the forms show them. */
function orderErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0] === "lines" ? (issue.path[2] === "qty" ? "qty" : "form") : String(issue.path[0]);
    errors[key] ??= issue.message;
  }
  return errors;
}

storeRoutes.post("/order", sameOriginOnly, smallBody, async (c) => {
  const body = await c.req.parseBody();
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
  // A filled honeypot is a bot: answer as if it worked, save nothing.
  if (text("website") !== "") return c.redirect("/", 303);
  const uid = UID.test(text("uid")) ? text("uid") : crypto.randomUUID();
  const contact = { name: text("name"), phone: text("phone"), note: text("note"), fulfilment: text("fulfilment") === "delivery" ? ("delivery" as const) : ("pickup" as const) };

  // From the cart page: a JSON list of choices. From a product's order form: one variant.
  const fromCart = "cart" in body;
  let fail: (errors: Record<string, string>, status: 400 | 429) => Response | Promise<Response>;
  let lines: unknown;
  if (fromCart) {
    const cartText = text("cart");
    const cart = parseCart(cartText);
    fail = (errors, status) => cartPage(c, { uid, ...contact, cart: cart ? cartText : "" }, errors, status);
    if (!cart) return fail({ form: "Your cart is empty or could not be read. Add the products again and retry." }, 400);
    lines = cartToOrderLines(cart);
  } else {
    const variantId = positiveId(text("variant"));
    const colourId = positiveId(text("colour"));
    const qty = Number(text("qty"));
    fail = (errors, status) => orderForm(c, variantId, colourId, { uid, qty, ...contact }, errors, status);
    lines = [{ variantId, colourId, qty }];
  }

  const parsed = orderInputSchema.safeParse({ ...contact, lines });
  if (!parsed.success) return fail(orderErrors(parsed.error.issues), 400);
  try {
    const { token } = await createOrder(c.env.DB, parsed.data, uid, await ipHash(clientIp(c)), Date.now());
    return c.redirect(`/order/${token}`, 303);
  } catch (err) {
    if (err instanceof AppError && (err.status === 400 || err.status === 429)) return fail({ form: err.message }, err.status);
    throw err;
  }
});

storeRoutes.get("/order/:token", async (c) => {
  const token = c.req.param("token");
  const order = TOKEN.test(token) ? await getOrderByToken(c.env.DB, token) : null;
  if (!order) return storeNotFound(c);
  return renderPage(c, {
    active: null,
    noFloat: true,
    noStore: true,
    meta: (shop) => ({ title: `Order #${order.number} — ${shop.shopName}`, description: `Your order with ${shop.shopName}.`, path: `/order/${token}`, noindex: true }),
    body: (shop) => <OrderDonePage shop={shop} order={order} />,
  });
});

// ---- Pre-bookings for upcoming launches ----

async function preBookForm(c: Context<AppEnv>, values: BookingFormValues, errors: Record<string, string>, status: 200 | 400 | 429 = 200) {
  // Launches the owner has switched on are offered as suggestions in the product field.
  const launches = (await activeBanners(c.env.DB, Date.now())).filter((b) => b.kind === "launch").map((b) => b.productName ?? b.headline);
  return renderPage(c, {
    active: null,
    noFloat: true,
    // The form carries a fresh idempotency key, so it is never cached; the page itself can be found in Google.
    noStore: true,
    status,
    meta: (shop) => ({
      title: `Pre-book a launch — ${shop.shopName}`,
      description: `Pre-book an upcoming phone, TV or appliance at ${shop.shopName}. We call you when it arrives.`,
      path: "/pre-book",
      noindex: status !== 200,
    }),
    body: (shop) => <PreBookPage shop={shop} values={values} errors={errors} launches={launches} />,
  });
}

storeRoutes.get("/pre-book", (c) => preBookForm(c, { uid: crypto.randomUUID(), item: (c.req.query("item") ?? "").slice(0, 120), name: "", phone: "", note: "" }, {}));

storeRoutes.post("/pre-book", sameOriginOnly, smallBody, async (c) => {
  const body = await c.req.parseBody();
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
  if (text("website") !== "") return c.redirect("/", 303);
  const values: BookingFormValues = { uid: UID.test(text("uid")) ? text("uid") : crypto.randomUUID(), item: text("item"), name: text("name"), phone: text("phone"), note: text("note") };
  const parsed = bookingInputSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return preBookForm(c, values, errors, 400);
  }
  try {
    const { token } = await createBooking(c.env.DB, parsed.data, values.uid, await ipHash(clientIp(c)), Date.now());
    return c.redirect(`/pre-book/${token}`, 303);
  } catch (err) {
    if (err instanceof AppError && err.status === 429) return preBookForm(c, values, { form: err.message }, 429);
    throw err;
  }
});

storeRoutes.get("/pre-book/:token", async (c) => {
  const token = c.req.param("token");
  const booking = TOKEN.test(token) ? await getBookingByToken(c.env.DB, token) : null;
  if (!booking) return storeNotFound(c);
  return renderPage(c, {
    active: null,
    noFloat: true,
    noStore: true,
    meta: (shop) => ({ title: `Pre-booking ${booking.number} — ${shop.shopName}`, description: `Your pre-booking with ${shop.shopName}.`, path: `/pre-book/${token}`, noindex: true }),
    body: (shop) => <BookingDonePage shop={shop} booking={booking} />,
  });
});

// ---- robots.txt and sitemap.xml ----

storeRoutes.get("/robots.txt", (c) => {
  const site = siteInfo(c);
  c.header("Cache-Control", "public, max-age=3600");
  const body = site.noindex
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /order\nDisallow: /cart\nDisallow: /search\nDisallow: /pre-book/\n\nSitemap: ${site.origin}/sitemap.xml\n`;
  return c.text(body);
});

storeRoutes.get("/sitemap.xml", async (c) => {
  const site = siteInfo(c);
  const [categories, brands, products] = await Promise.all([listCategories(c.env.DB), listBrands(c.env.DB), publishedSlugs(c.env.DB)]);
  const entries: { path: string; lastmod?: number }[] = [
    ...SITEMAP_PATHS.map((path) => ({ path })),
    ...categories.map((x) => ({ path: `/category/${x.slug}` })),
    ...brands.map((b) => ({ path: `/brands/${b.slug}` })),
    ...COLLECTIONS.filter((x) => x.categories.length > 1).map((x) => ({ path: `/collections/${x.slug}` })),
    ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt })),
  ];
  const urls = entries
    .map((e) => `  <url><loc>${site.origin}${e.path}</loc>${e.lastmod ? `<lastmod>${new Date(e.lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`)
    .join("\n");
  c.header("Cache-Control", "public, max-age=3600");
  c.header("Content-Type", "application/xml; charset=utf-8");
  return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});
