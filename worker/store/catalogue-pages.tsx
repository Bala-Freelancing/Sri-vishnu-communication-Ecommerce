/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { whatsAppLink } from "../../shared/india";
import {
  categoryTypes, imagesForColour, pickVariant, PRICE_RANGES, stockState, type CategoryType, type ListFilters,
  brandSlug, type Brand, type Category, type Collection, type ProductDetail, type ProductSummary,
} from "../../shared/catalogue";
import { discountPercent, formatRupees, rupeesDecimal } from "../../shared/money";
import { orderLimit } from "../../shared/orders";
import type { ShopSettings } from "../../shared/settings";
import { ChatIcon } from "./Layout";
import type { ProductListPage, SortKey } from "../services/catalogue";

// ---------- shared pieces ----------

const Price: FC<{ pricePaise: number; mrpPaise: number; prefix?: string | undefined }> = ({ pricePaise, mrpPaise, prefix }) => {
  const off = discountPercent(mrpPaise, pricePaise);
  return (
    <p class="price">
      {prefix && <span class="price-from">{prefix} </span>}
      <span class="price-now">{formatRupees(pricePaise)}</span>
      {off > 0 && (
        <>
          {" "}
          <s class="price-mrp">{formatRupees(mrpPaise)}</s> <span class="price-off">{off}% off</span>
        </>
      )}
    </p>
  );
};

const Picture: FC<{ src: string; alt: string; eager?: boolean; width: number; height: number }> = ({ src, alt, eager, width, height }) =>
  src ? (
    <img src={src} alt={alt} width={width} height={height} loading={eager ? "eager" : "lazy"} decoding="async" />
  ) : (
    <span class="no-photo" role="img" aria-label={`${alt} (photo coming soon)`}>
      Photo coming soon
    </span>
  );

/** The tick beside "Added to your cart"; cart.js draws it once the cart is really saved. */
const Tick: FC = () => (
  <svg class="tick" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" />
  </svg>
);

export const ProductCard: FC<{ p: ProductSummary; anchor?: string | undefined }> = ({ p, anchor }) => (
  <article class="card" id={anchor}>
    <a class="card-pic" href={`/products/${p.slug}`} tabindex={-1} aria-hidden="true">
      <Picture src={p.imageSrc} alt={p.imageAlt} width={400} height={400} />
    </a>
    {p.brand && <p class="card-brand">{p.brand}</p>}
    <h3 class="card-name">
      <a href={`/products/${p.slug}`}>{p.name}</a>
    </h3>
    {p.fromPricePaise > 0 ? (
      <Price pricePaise={p.fromPricePaise} mrpPaise={p.fromMrpPaise} prefix={p.variantCount > 1 ? "From" : undefined} />
    ) : (
      <p class="price">Ask for price</p>
    )}
    {!p.orderable && p.fromPricePaise > 0 && <p class="card-stock">Out of stock</p>}
  </article>
);

/** `adapt`: the home page's row sizes its columns to how many products it has (store.css). */
export const ProductGrid: FC<{ products: ProductSummary[]; adapt?: boolean }> = ({ products, adapt }) => (
  <div class="grid" data-count={adapt ? String(products.length) : undefined}>
    {products.map((p) => (
      <ProductCard p={p} />
    ))}
  </div>
);

// ---------- list pages ----------

const SORTS: { key: SortKey; label: string }[] = [
  { key: "new", label: "Newest" },
  { key: "price-low", label: "Price: low–high" },
  { key: "price-high", label: "Price: high–low" },
];

export interface ProductsPageProps {
  shop: ShopSettings;
  categories: Category[];
  brands: Brand[];
  /** Which list this is: everything, one category, one brand, or search results. */
  kind: "all" | "category" | "brand" | "search" | "collection";
  category: Category | null;
  brand: Brand | null;
  collection: Collection | null;
  /** The categories of the collection, for its lead line and sidebar. */
  inCollection: Category[];
  /** The products shown (the first pages that pass the filters), their total and the filter counts. */
  list: ProductListPage;
  q: string;
  sort: SortKey;
  /** Path of this list, kept when the visitor searches or re-sorts. */
  base: string;
  /** A kind of product inside the category (Audio, Smartwatches, Air fryers), or null for all of it. */
  type?: CategoryType | null;
  filters?: ListFilters;
  /** Which page of PAGE_SIZE products is shown, from 1. */
  page?: number;
}

const NO_FILTERS: ListFilters = { brand: null, price: null, inStock: false };

/** Products on one page of a list. Each page renders only its own products, so lists of any length work. */
export const PAGE_SIZE = 24;

/** Page numbers to show around the current one: the first, the last and two either side, with gaps. */
export function pageWindow(page: number, last: number): (number | "gap")[] {
  const out: (number | "gap")[] = [];
  for (let n = 1; n <= last; n++) {
    if (n === 1 || n === last || Math.abs(n - page) <= 2) out.push(n);
    else if (out[out.length - 1] !== "gap") out.push("gap");
  }
  return out;
}

const plural = (n: number) => (n === 1 ? "1 product" : `${n} products`);

export const ProductsPage: FC<ProductsPageProps> = ({ shop, categories, brands, kind, category, brand, collection, inCollection, list, filters = NO_FILTERS, page = 1, q, sort, base, type = null }) => {
  type Changes = { q?: string; sort?: SortKey; type?: string | null; brand?: string | null; price?: string | null; stock?: boolean; page?: number };
  const href = (changes: Changes) => {
    const params = new URLSearchParams();
    const pick = <T,>(k: keyof Changes, now: T) => (k in changes ? (changes[k] as T) : now);
    const nt = pick("type", type?.slug ?? null);
    const nq = pick("q", q);
    const ns = pick("sort", sort);
    const nb = pick("brand", filters.brand);
    const np = pick("price", filters.price?.key ?? null);
    const nst = pick("stock", filters.inStock);
    const pg = pick("page", 1);
    if (nt) params.set("type", nt);
    if (nq) params.set("q", nq);
    if (nb) params.set("brand", nb);
    if (np) params.set("price", np);
    if (nst) params.set("stock", "in");
    if (ns !== "new") params.set("sort", ns);
    if (pg > 1) params.set("page", String(pg));
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const types = category ? categoryTypes(category.slug) : [];
  const title = type ? type.name : kind === "collection" ? collection!.name : kind === "category" ? category!.name : kind === "brand" ? brand!.name : kind === "search" ? (q ? `Results for “${q}”` : "Search") : "All products";
  const lead = type
    ? `In ${category!.name}.`
    : kind === "collection"
      ? `${inCollection.map((x) => x.name).join(", ")}.`
      : kind === "category"
        ? `${category!.blurb}.`
        : kind === "brand"
          ? `${brand!.name} at ${shop.shopName}.`
          : kind === "search"
            ? q
              ? ""
              : "Search by product name, model or brand."
            : "Phones, TVs and home appliances from every brand we stock.";
  // Counts for each filter choice, with the other filters applied: what a click would show.
  const brandCounts = new Map(list.brands.map((b) => [b.slug, b]));
  const priceCounts = PRICE_RANGES.map((r) => ({ r, count: list.prices.get(r.key) ?? 0 })).filter((x) => x.count > 0 || filters.price?.key === x.r.key);
  const inStockCount = list.inStock;
  const shown = list.products;
  const lastPage = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const first = (page - 1) * PAGE_SIZE + 1;
  const sortLabel = (x: (typeof SORTS)[number]) => (x.key === "new" && q ? "Best match" : x.label);
  const chips: { label: string; href: string }[] = [
    ...(type ? [{ label: type.name, href: href({ type: null }) }] : []),
    ...(q ? [{ label: `“${q}”`, href: kind === "search" ? "/products" : href({ q: "" }) }] : []),
    ...(filters.brand ? [{ label: brandCounts.get(filters.brand)?.name ?? filters.brand, href: href({ brand: null }) }] : []),
    ...(filters.price ? [{ label: filters.price.label, href: href({ price: null }) }] : []),
    ...(filters.inStock ? [{ label: "In stock", href: href({ stock: false }) }] : []),
  ];
  const clearAll = kind === "search" ? (q ? `/search?q=${encodeURIComponent(q)}` : "/search") : type ? `${base}?type=${type.slug}` : base;
  const ask = whatsAppLink(shop.whatsappNumber, `Hi ${shop.shopName}, I'm looking for ${q || type?.name.toLowerCase() || category?.name.toLowerCase() || brand?.name || "a product"}. Do you have it?`);
  const Dot: FC<{ on: boolean }> = ({ on }) => <span class={on ? "radio on" : "radio"} aria-hidden="true" />;
  return (
    <>
      <section class="list-band">
        <div class="wrap">
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </div>
      </section>
      <section class="wrap list-layout">
        {/* On phones the filters fold into "Filters"; on wider screens they are always open (store.css). */}
        <details class="filters-box">
          <summary class="filters-toggle">
            Filter{chips.length > 0 ? ` (${chips.length})` : ""}
          </summary>
          <aside class="filters" aria-label="Filters">
            <form class="filter-search" method="get" action={kind === "all" || kind === "search" ? "/search" : base} role="search">
              <label class="sr" for="q">
                Search products
              </label>
              <input id="q" name="q" type="search" value={q} placeholder={kind === "collection" ? `Search ${collection!.name.toLowerCase()}` : kind === "category" ? `Search ${category!.name.toLowerCase()}` : kind === "brand" ? `Search ${brand!.name}` : "Search products"} maxlength={60} autocomplete="off" />
              {sort !== "new" && <input type="hidden" name="sort" value={sort} />}
              {type && <input type="hidden" name="type" value={type.slug} />}
            </form>
            <nav aria-label="Categories">
              <h2 class="filters-title">Category</h2>
              <ul class="radio-list">
                <li>
                  <a href="/products" aria-current={kind === "all" ? "page" : undefined}>
                    <Dot on={kind === "all"} />
                    All products
                  </a>
                </li>
                {categories.map((c) => (
                  <li>
                    <a href={`/category/${c.slug}`} aria-current={category?.id === c.id && !type ? "page" : undefined}>
                      <Dot on={category?.id === c.id || inCollection.some((x) => x.id === c.id)} />
                      {c.name}
                    </a>
                    {category?.id === c.id && types.length > 0 && (
                      <ul class="radio-list sub">
                        {types.map((t) => (
                          <li>
                            <a href={href({ type: t.slug })} aria-current={type?.slug === t.slug ? "page" : undefined}>
                              <Dot on={type?.slug === t.slug} />
                              {t.name}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
            {!brand && brandCounts.size > 1 && (
              <nav aria-label="Brand">
                <h2 class="filters-title">Brand</h2>
                <ul class="radio-list">
                  {[...brandCounts.entries()]
                    .sort((x, y) => x[1].name.localeCompare(y[1].name))
                    .map(([slug, b]) => (
                      <li>
                        <a href={href({ brand: filters.brand === slug ? null : slug })} aria-current={filters.brand === slug ? "true" : undefined} rel="nofollow">
                          <Dot on={filters.brand === slug} />
                          {b.name}
                          <span class="filter-count">{b.count}</span>
                        </a>
                      </li>
                    ))}
                </ul>
              </nav>
            )}
            {brand && brands.length > 1 && (
              <nav aria-label="Brands">
                <h2 class="filters-title">Brands</h2>
                <ul class="radio-list">
                  {brands.map((b) => (
                    <li>
                      <a href={`/brands/${b.slug}`} aria-current={brand.slug === b.slug ? "page" : undefined}>
                        <Dot on={brand.slug === b.slug} />
                        {b.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {priceCounts.length > 1 && (
              <nav aria-label="Price">
                <h2 class="filters-title">Price</h2>
                <ul class="radio-list">
                  {priceCounts.map(({ r, count }) => (
                    <li>
                      <a href={href({ price: filters.price?.key === r.key ? null : r.key })} aria-current={filters.price?.key === r.key ? "true" : undefined} rel="nofollow">
                        <Dot on={filters.price?.key === r.key} />
                        {r.label}
                        <span class="filter-count">{count}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {(inStockCount > 0 || filters.inStock) && (
              <nav aria-label="Availability">
                <h2 class="filters-title">Availability</h2>
                <ul class="radio-list">
                  <li>
                    <a href={href({ stock: !filters.inStock })} aria-current={filters.inStock ? "true" : undefined} rel="nofollow">
                      <Dot on={filters.inStock} />
                      In stock only
                      <span class="filter-count">{inStockCount}</span>
                    </a>
                  </li>
                </ul>
              </nav>
            )}
            <p class="filters-sub">Prices include GST.</p>
          </aside>
        </details>

        <div class="list-main">
          {(list.unfiltered > 0 || chips.length > 0) && (
            <div class="list-tools">
              <p class="list-count" role="status">
                {plural(list.total)}
              </p>
              {list.total > 1 && (
                <nav class="sort-links" aria-label="Sort">
                  <span>Sort</span>
                  {SORTS.map((x) => (
                    <a href={href({ sort: x.key })} aria-current={x.key === sort ? "true" : undefined} rel="nofollow">
                      {sortLabel(x)}
                    </a>
                  ))}
                </nav>
              )}
              {list.total > 1 && (
                // Phones: one compact "Sort by" button beside "Filter" instead of a row of links.
                <details class="sort-menu">
                  <summary>Sort by</summary>
                  <nav aria-label="Sort">
                    {SORTS.map((x) => (
                      <a href={href({ sort: x.key })} aria-current={x.key === sort ? "true" : undefined} rel="nofollow">
                        {sortLabel(x)}
                      </a>
                    ))}
                  </nav>
                </details>
              )}
            </div>
          )}
          {chips.length > 0 && (
            <p class="active-filters">
              {chips.map((c) => (
                <a href={c.href} rel="nofollow">
                  {c.label}
                  <span aria-hidden="true"> ×</span>
                  <span class="sr-only"> (remove this filter)</span>
                </a>
              ))}
              {chips.length > 1 && (
                <a class="clear-all" href={clearAll} rel="nofollow">
                  Clear all
                </a>
              )}
            </p>
          )}
          {shown.length ? (
            <>
              <div class="grid">
                {shown.map((p) => (
                  <ProductCard p={p} />
                ))}
              </div>
              {lastPage > 1 && (
                <nav class="pager" aria-label="Pages">
                  {page > 1 ? (
                    <a class="pager-step" href={href({ page: page - 1 })} rel="prev">
                      <span aria-hidden="true">‹ </span>Previous
                    </a>
                  ) : (
                    <span class="pager-step" aria-hidden="true" />
                  )}
                  <ol>
                    {pageWindow(page, lastPage).map((n) =>
                      n === "gap" ? (
                        <li class="pager-gap" aria-hidden="true">
                          …
                        </li>
                      ) : (
                        <li>
                          <a href={href({ page: n })} aria-current={n === page ? "page" : undefined} aria-label={`Page ${n}`}>
                            {n}
                          </a>
                        </li>
                      ),
                    )}
                  </ol>
                  {page < lastPage ? (
                    <a class="pager-step" href={href({ page: page + 1 })} rel="next">
                      Next<span aria-hidden="true"> ›</span>
                    </a>
                  ) : (
                    <span class="pager-step" aria-hidden="true" />
                  )}
                  <p class="pager-count">
                    {first}–{first + shown.length - 1} of {list.total}
                  </p>
                </nav>
              )}
            </>
          ) : (
            <div class="empty">
              <p class="lead">
                {chips.length > (q ? 1 : 0) || (list.unfiltered > 0 && !q)
                  ? "No products match these filters."
                  : q
                    ? `Nothing matches “${q}”.`
                    : kind === "search"
                      ? "Type what you are looking for."
                      : "No products here yet."}
              </p>
              {list.unfiltered > 0 && chips.length > 0 && (
                <p>
                  <a href={clearAll}>Clear the filters</a>
                </p>
              )}
              {q && list.unfiltered === 0 && <p>Check the spelling, try fewer words or a brand name, or browse a category:</p>}
              {q && list.unfiltered === 0 && (
                <ul class="empty-links">
                  {categories.map((c) => (
                    <li>
                      <a href={`/category/${c.slug}`}>{c.name}</a>
                    </li>
                  ))}
                </ul>
              )}
              {ask && (q || kind !== "search") && (
                <p>
                  <a class="btn btn-wa" href={ask} rel="noopener" target="_blank">
                    <ChatIcon />
                    Ask us on WhatsApp
                  </a>
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
};

// ---------- product page ----------

export interface ProductPageInput {
  shop: ShopSettings;
  product: ProductDetail;
  /** Absolute address of this product's page, sent in the WhatsApp message. */
  url: string;
  variantId?: number | undefined;
  colourId?: number | undefined;
  /** A few products from the same category (same brand first), shown under the product. */
  related?: ProductSummary[];
}

export function productWhatsAppText(shopName: string, product: ProductDetail, variantLabel: string | undefined, colourName: string | undefined, priceText: string | undefined, url: string): string {
  const choice = [variantLabel, colourName].filter(Boolean).join(", ");
  return [
    `Hi ${shopName}, I'm interested in ${product.name}${choice ? ` (${choice})` : ""}${priceText ? ` at ${priceText}` : ""}.`,
    "Is it available?",
    url,
  ].join("\n");
}

const LineIcon: FC<{ d: string }> = ({ d }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** Product page laid out like the Sabina template: thumbnails, big picture, buy column, accordions. */
export const ProductPage: FC<ProductPageInput> = ({ shop, product, url, variantId, colourId, related = [] }) => {
  const variant = pickVariant(product.variants, variantId);
  const colour = product.colours.find((c) => c.id === colourId) ?? product.colours[0];
  const pictures = imagesForColour(product.images, colour?.id ?? null);
  const state = variant ? stockState(variant.stock) : "out";
  const pageHref = (v?: number, c?: number) => {
    const params = new URLSearchParams();
    if (v) params.set("variant", String(v));
    if (c) params.set("colour", String(c));
    const qs = params.toString();
    return `/products/${product.slug}${qs ? `?${qs}` : ""}`;
  };
  const enquiry = whatsAppLink(
    shop.whatsappNumber,
    productWhatsAppText(shop.shopName, product, variant?.label, colour?.name, variant ? formatRupees(variant.pricePaise) : undefined, url),
  );
  const canBuy = variant !== undefined && state !== "out";
  const maxQty = variant ? Math.max(1, orderLimit(variant.stock, variant.stockChecked)) : 1;
  // A placeholder count is not shown as a fact: the customer is told to check with the showroom.
  const unchecked = variant !== undefined && state !== "out" && !variant.stockChecked;
  const model = product.specs.find((sp) => /^(model|model number|sku)\b/i.test(sp.label))?.value;
  const stockText = !variant ? "Ask us for availability" : state === "out" ? "Out of stock" : unchecked ? "Check showroom availability" : state === "low" ? `Only ${variant.stock} left` : `${variant.stock} in stock`;

  return (
    <article class="page product">
      <div class="wrap">
        <nav class="crumbs" aria-label="Breadcrumb">
          <a href="/">Home</a> <span aria-hidden="true">›</span> <a href="/products">Products</a> <span aria-hidden="true">›</span>{" "}
          <a href={`/category/${product.category.slug}`}>{product.category.name}</a> <span aria-hidden="true">›</span> <span aria-current="page">{product.name}</span>
        </nav>
        <div class="product-grid">
          <div class={pictures.length > 1 ? "gallery has-thumbs" : "gallery"}>
            {pictures.length > 1 && (
              <ul class="thumbs" aria-label="More photos">
                {pictures.slice(0, 8).map((img, i) => (
                  <li>
                    {/* Without JavaScript each thumbnail opens the full photo; cart.js swaps the big picture instead. */}
                    <a href={img.src} data-thumb={img.src} data-alt={img.alt || product.name} aria-current={i === 0 ? "true" : undefined} aria-label={`Photo ${i + 1}: ${img.alt || product.name}`}>
                      <img src={img.src} alt="" width={96} height={96} loading="lazy" decoding="async" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <div class="gallery-main">
              {pictures[0] ? (
                <img src={pictures[0].src} alt={pictures[0].alt || product.name} width={900} height={900} data-main-photo fetchpriority="high" decoding="async" />
              ) : (
                <Picture src="" alt={product.name} width={900} height={900} eager />
              )}
            </div>
          </div>

          <div class="buy">
            <p class="buy-meta">
              <span class={unchecked ? "stock stock-ask" : `stock stock-${state}`}>{stockText}</span>
              {brandSlug(product.brand) && (
                <>
                  <span aria-hidden="true"> · </span>
                  <a href={`/brands/${brandSlug(product.brand)}`}>{product.brand.trim()}</a>
                </>
              )}
            </p>
            <h1>{product.name}</h1>
            {model && <p class="buy-model">Model {model}</p>}
            {variant ? <Price pricePaise={variant.pricePaise} mrpPaise={variant.mrpPaise} /> : <p class="price">Ask for price</p>}
            {product.tagline && <p class="buy-tagline">{product.tagline}</p>}

            {product.variants.length > 1 && (
              <fieldset class="choices">
                <legend>Version</legend>
                {product.variants.map((v) => (
                  <a href={pageHref(v.id, colour?.id)} aria-current={v.id === variant?.id ? "true" : undefined} rel="nofollow" class={v.stock <= 0 ? "is-out" : undefined}>
                    {v.label}
                    {v.stock <= 0 && <span class="sr-only"> (out of stock)</span>}
                  </a>
                ))}
              </fieldset>
            )}

            {(product.variants.length === 1 || product.colours.length === 1) && (
              <dl class="buy-config">
                {product.variants.length === 1 && variant && (
                  <div>
                    <dt>Version</dt>
                    <dd>{variant.label}</dd>
                  </div>
                )}
                {product.colours.length === 1 && colour && (
                  <div>
                    <dt>Colour</dt>
                    <dd>{colour.name}</dd>
                  </div>
                )}
              </dl>
            )}

            {product.colours.length > 1 && (
              <fieldset class="choices">
                <legend>Colour</legend>
                {product.colours.map((c) => (
                  <a href={pageHref(variant?.id, c.id)} aria-current={c.id === colour?.id ? "true" : undefined} rel="nofollow">
                    {c.name}
                  </a>
                ))}
              </fieldset>
            )}

            {canBuy && (
              <div class="buy-box" data-buy>
                {/* The stepper and Add to cart need cart.js; without it, Request order still works. */}
                <div class="qty js-only" hidden data-qty>
                  <button type="button" data-qty-step="-1" aria-label="One less">
                    −
                  </button>
                  <input type="number" inputmode="numeric" min="1" max={String(maxQty)} value="1" aria-label="Quantity" data-qty-input />
                  <button type="button" data-qty-step="1" aria-label="One more">
                    +
                  </button>
                </div>
                <button class="btn btn-dark btn-block js-only" type="button" data-add-to-cart data-variant={String(variant!.id)} data-colour={colour ? String(colour.id) : ""} data-max={String(maxQty)} hidden>
                  Add to cart
                </button>
                {/* cart.js adds the chosen quantity to this link, so the order form opens with it. */}
                <a class="btn btn-outline btn-block" href={`/order?variant=${variant!.id}${colour ? `&colour=${colour.id}` : ""}`} rel="nofollow" data-order-now>
                  Request order
                </a>
                <p class="cart-added" data-cart-added role="status" hidden>
                  <Tick />
                  Added to your cart. <a href="/cart">View cart</a>
                </p>
              </div>
            )}
            {enquiry && (
              <p class="buy-wa">
                <a class="btn btn-wa btn-block" href={enquiry} rel="noopener" target="_blank">
                  <ChatIcon />
                  {state === "out" ? "Ask when it's back" : "Ask on WhatsApp"}
                </a>
              </p>
            )}

            <ul class="perks">
              <li>
                <LineIcon d="M12 3v18M8 7h6a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h7" />
                Price includes GST
              </li>
              <li>
                <LineIcon d="M3 10.5 12 4l9 6.5V20H3zM9 20v-6h6v6" />
                Pick up from our showroom{shop.city ? ` in ${shop.city}` : ""}
              </li>
              <li>
                <LineIcon d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />
                Manufacturer warranty
              </li>
            </ul>

            <div class="accordion">
              {!product.description && product.highlights.length === 0 && (
                <details open>
                  <summary>About this product</summary>
                  <p class="to-confirm">The full description of this product is being confirmed. Ask us on WhatsApp or at the showroom for details.</p>
                </details>
              )}
              {(product.description || product.highlights.length > 0) && (
                <details open>
                  <summary>About this product</summary>
                  {product.highlights.length > 0 && (
                    <ul class="highlights">
                      {product.highlights.map((h) => (
                        <li>{h}</li>
                      ))}
                    </ul>
                  )}
                  {product.description.split(/\n{2,}/).filter(Boolean).map((para) => (
                    <p>{para}</p>
                  ))}
                </details>
              )}
              <details>
                <summary>Specifications</summary>
                {product.specs.length > 0 ? (
                  <dl class="specs">
                    {product.specs.map((sp) => (
                      <div>
                        <dt>{sp.label}</dt>
                        <dd>{sp.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p class="to-confirm">Specifications for this model are being confirmed. Ask us for the exact model number and specifications before you order.</p>
                )}
              </details>
              <details>
                <summary>Warranty</summary>
                <p>
                  {product.specs.find((sp) => /warranty/i.test(sp.label))?.value
                    ? `${product.specs.find((sp) => /warranty/i.test(sp.label))!.value}, on the manufacturer's terms.`
                    : "Covered by the manufacturer's warranty on the brand's own terms."}{" "}
                  The shop confirms the warranty for your exact model when you order, and gives you the bill you need to claim it.
                </p>
              </details>
              <details>
                <summary>Delivery &amp; pickup</summary>
                <p>
                  Order here or on WhatsApp and the shop confirms stock and price with you. Collect it from the showroom{shop.city ? ` in ${shop.city}` : ""}, or ask us about delivery
                  and installation near you. <a href="/shipping">More about delivery</a>
                </p>
              </details>
              <details>
                <summary>Payment</summary>
                <p>Nothing is charged on this website. You pay at the showroom or on delivery.</p>
              </details>
            </div>
          </div>
        </div>
      </div>
      {canBuy && (
        // Phones: the price and the two actions stay at the foot of the screen while the customer
        // reads; cart.js hides the bar while the buy box itself is on screen.
        <div class="buy-bar" data-buy data-buy-bar>
          <p class="buy-bar-price">
            <strong>{formatRupees(variant!.pricePaise)}</strong>
            <span>{[variant!.label, colour?.name].filter(Boolean).join(" · ")}</span>
            <a class="buy-bar-added" href="/cart" data-cart-added hidden>
              <Tick />
              Added · View cart
            </a>
          </p>
          <button class="btn btn-dark js-only" type="button" data-add-to-cart data-variant={String(variant!.id)} data-colour={colour ? String(colour.id) : ""} data-max={String(maxQty)} hidden>
            Add to cart
          </button>
          <a class="btn btn-primary" href={`/order?variant=${variant!.id}${colour ? `&colour=${colour.id}` : ""}`} rel="nofollow" data-order-now>
            Request order
          </a>
        </div>
      )}
      {related.length > 0 && (
        <section class="section related" aria-labelledby="related-title">
          <div class="wrap">
            <h2 class="section-title" id="related-title">
              More in {product.category.name}
            </h2>
            <ProductGrid products={related} />
          </div>
        </section>
      )}
    </article>
  );
};

/** schema.org Product data (rich results in Google). */
export function productJsonLd(product: ProductDetail, origin: string, url: string): Record<string, unknown> {
  const abs = (src: string) => (src.startsWith("/") ? `${origin}${src}` : src);
  const prices = product.variants.map((v) => v.pricePaise);
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category.name,
    url,
  };
  const description = product.description || product.tagline;
  if (description) data.description = description.slice(0, 500);
  const images = product.images.map((i) => abs(i.src));
  if (images.length) data.image = images.slice(0, 6);
  if (prices.length) {
    data.offers = {
      "@type": "AggregateOffer",
      priceCurrency: "INR",
      lowPrice: rupeesDecimal(Math.min(...prices)),
      highPrice: rupeesDecimal(Math.max(...prices)),
      offerCount: prices.length,
    };
    // Only a count the owner set is stated; a placeholder count says nothing about availability.
    const inStock = product.variants.filter((v) => v.stock > 0);
    if (!inStock.length) (data.offers as Record<string, unknown>).availability = "https://schema.org/OutOfStock";
    else if (inStock.some((v) => v.stockChecked)) (data.offers as Record<string, unknown>).availability = "https://schema.org/InStock";
  }
  return data;
}

export function breadcrumbJsonLd(origin: string, items: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${origin}${it.path}` })),
  };
}

