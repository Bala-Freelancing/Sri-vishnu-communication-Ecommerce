/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import { whatsAppLink } from "../../shared/india";
import {
  imagesForColour, pickVariant, stockLabel, stockState,
  brandSlug, type Brand, type Category, type ProductDetail, type ProductSummary,
} from "../../shared/catalogue";
import { discountPercent, formatRupees, rupeesDecimal } from "../../shared/money";
import type { ShopSettings } from "../../shared/settings";
import { ChatIcon } from "./Layout";
import type { SortKey } from "../services/catalogue";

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

export const ProductCard: FC<{ p: ProductSummary }> = ({ p }) => (
  <article class="card">
    <a class="card-pic" href={`/products/${p.slug}`} tabindex={-1} aria-hidden="true">
      <Picture src={p.imageSrc} alt={p.imageAlt} width={400} height={400} />
    </a>
    {p.brand && <p class="card-brand">{p.brand}</p>}
    <h3 class="card-name">
      <a href={`/products/${p.slug}`}>{p.name}</a>
    </h3>
    {p.tagline && <p class="card-tag">{p.tagline}</p>}
    {p.fromPricePaise > 0 ? (
      <Price pricePaise={p.fromPricePaise} mrpPaise={p.fromMrpPaise} prefix={p.variantCount > 1 ? "From" : undefined} />
    ) : (
      <p class="price">Ask for price</p>
    )}
    {!p.inStock && p.fromPricePaise > 0 && <p class="card-stock">Out of stock</p>}
  </article>
);

export const ProductGrid: FC<{ products: ProductSummary[] }> = ({ products }) => (
  <div class="grid">
    {products.map((p) => (
      <ProductCard p={p} />
    ))}
  </div>
);

// ---------- list pages ----------

const SORTS: { key: SortKey; label: string }[] = [
  { key: "new", label: "Newest" },
  { key: "price-low", label: "Price: low to high" },
  { key: "price-high", label: "Price: high to low" },
];

export interface ProductsPageProps {
  shop: ShopSettings;
  categories: Category[];
  brands: Brand[];
  /** Which list this is: everything, one category, one brand, or search results. */
  kind: "all" | "category" | "brand" | "search";
  category: Category | null;
  brand: Brand | null;
  products: ProductSummary[];
  q: string;
  sort: SortKey;
  /** Path of this list, kept when the visitor searches or re-sorts. */
  base: string;
}

export const ProductsPage: FC<ProductsPageProps> = ({ shop, categories, brands, kind, category, brand, products, q, sort, base }) => {
  const href = (changes: { q?: string; sort?: SortKey }) => {
    const params = new URLSearchParams();
    const nq = changes.q ?? q;
    const ns = changes.sort ?? sort;
    if (nq) params.set("q", nq);
    if (ns !== "new") params.set("sort", ns);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const title = kind === "category" ? category!.name : kind === "brand" ? brand!.name : kind === "search" ? (q ? `Results for “${q}”` : "Search") : "All products";
  const lead =
    kind === "category"
      ? category!.blurb
      : kind === "brand"
        ? `${brand!.count === 1 ? "1 product" : `${brand!.count} products`} from ${brand!.name} at ${shop.shopName}.`
        : kind === "search"
          ? q
            ? `${products.length === 1 ? "1 product" : `${products.length} products`} found.`
            : "Search by product name, model or brand."
          : "Phones, TVs and home appliances from every brand we stock.";
  const ask = whatsAppLink(shop.whatsappNumber, `Hi ${shop.shopName}, I'm looking for ${q || category?.name.toLowerCase() || brand?.name || "a product"}. Do you have it?`);
  return (
    <section class="page">
      <div class="wrap">
        <h1>{title}</h1>
        {lead && <p class="lead">{lead}</p>}

        <nav class="chips" aria-label="Categories">
          <a href="/products" aria-current={kind === "all" ? "page" : undefined}>All</a>
          {categories.map((c) => (
            <a href={`/category/${c.slug}`} aria-current={category?.id === c.id ? "page" : undefined}>
              {c.name}
            </a>
          ))}
        </nav>
        {brands.length > 1 && (
          <nav class="chips chips-brands" aria-label="Brands">
            {brands.map((b) => (
              <a href={`/brands/${b.slug}`} aria-current={brand?.slug === b.slug ? "page" : undefined}>
                {b.name}
              </a>
            ))}
          </nav>
        )}

        <div class="list-tools">
          <form class="tools" method="get" action={kind === "all" ? "/search" : base} role="search">
            <label class="sr" for="q">Search products</label>
            <input id="q" name="q" type="search" value={q} placeholder={kind === "category" ? `Search ${category!.name.toLowerCase()}` : kind === "brand" ? `Search ${brand!.name}` : "Search products"} maxlength={60} autocomplete="off" />
            {sort !== "new" && <input type="hidden" name="sort" value={sort} />}
            <button class="btn btn-plain" type="submit">Search</button>
          </form>
          <p class="sorts">
            Sort:{" "}
            {SORTS.map((s) => (
              <a href={href({ sort: s.key })} aria-current={s.key === sort ? "true" : undefined} rel="nofollow">
                {s.label}
              </a>
            ))}
          </p>
        </div>

        {products.length ? (
          <ProductGrid products={products} />
        ) : (
          <div class="empty">
            <p class="lead">{q ? `Nothing matches “${q}”.` : kind === "search" ? "Type what you are looking for above." : "No products here yet."}</p>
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
}

export function productWhatsAppText(shopName: string, product: ProductDetail, variantLabel: string | undefined, colourName: string | undefined, priceText: string | undefined, url: string): string {
  const choice = [variantLabel, colourName].filter(Boolean).join(", ");
  return [
    `Hi ${shopName}, I'm interested in ${product.name}${choice ? ` (${choice})` : ""}${priceText ? ` at ${priceText}` : ""}.`,
    "Is it available?",
    url,
  ].join("\n");
}

export const ProductPage: FC<ProductPageInput> = ({ shop, product, url, variantId, colourId }) => {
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

  return (
    <article class="page product">
      <div class="wrap">
        <nav class="crumbs" aria-label="Breadcrumb">
          <a href="/products">Products</a> › <a href={`/category/${product.category.slug}`}>{product.category.name}</a> › <span aria-current="page">{product.name}</span>
        </nav>
        <div class="product-grid">
          <div class="gallery">
            <div class="gallery-main">
              <Picture src={pictures[0]?.src ?? ""} alt={pictures[0]?.alt || product.name} width={800} height={800} eager />
            </div>
            {pictures.length > 1 && (
              <ul class="gallery-more">
                {pictures.slice(1, 7).map((i) => (
                  <li>
                    <img src={i.src} alt={i.alt || product.name} width={160} height={160} loading="lazy" decoding="async" />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div class="buy">
            {product.brand.trim() && brandSlug(product.brand) && (
              <p class="product-brand">
                <a href={`/brands/${brandSlug(product.brand)}`}>{product.brand.trim()}</a>
              </p>
            )}
            <h1>{product.name}</h1>
            {product.tagline && <p class="lead">{product.tagline}</p>}

            {variant ? <Price pricePaise={variant.pricePaise} mrpPaise={variant.mrpPaise} /> : <p class="price">Ask for price</p>}
            <p class={`stock stock-${state}`}>{variant ? stockLabel[state] : "Ask us for availability"}</p>

            {product.variants.length > 1 && (
              <fieldset class="choices">
                <legend>Choose a version</legend>
                {product.variants.map((v) => (
                  <a href={pageHref(v.id, colour?.id)} aria-current={v.id === variant?.id ? "true" : undefined} rel="nofollow">
                    <span>{v.label}</span>
                    <small>{formatRupees(v.pricePaise)}{v.stock <= 0 ? " · out of stock" : ""}</small>
                  </a>
                ))}
              </fieldset>
            )}

            {product.colours.length > 1 && (
              <fieldset class="choices colours">
                <legend>Colour: {colour?.name}</legend>
                {product.colours.map((c) => (
                  <a href={pageHref(variant?.id, c.id)} aria-current={c.id === colour?.id ? "true" : undefined} rel="nofollow">
                    {c.swatch && (
                      // SVG fill, not a style attribute: the store CSP forbids inline styles.
                      <svg class="swatch" viewBox="0 0 10 10" aria-hidden="true">
                        <circle cx="5" cy="5" r="4.5" fill={c.swatch} />
                      </svg>
                    )}
                    <span>{c.name}</span>
                  </a>
                ))}
              </fieldset>
            )}

            {(enquiry || (variant && state !== "out")) && (
              <p class="buy-actions">
                {variant && state !== "out" && (
                  <>
                    {/* Shown only when cart.js runs; without JavaScript "Order now" still works. */}
                    <button
                      class="btn btn-primary js-only"
                      type="button"
                      data-add-to-cart
                      data-variant={String(variant.id)}
                      data-colour={colour ? String(colour.id) : ""}
                      data-max={String(Math.min(variant.stock, 10))}
                      hidden
                    >
                      Add to cart
                    </button>
                    <a class="btn btn-dark" href={`/order?variant=${variant.id}${colour ? `&colour=${colour.id}` : ""}`} rel="nofollow">
                      Order now
                    </a>
                  </>
                )}
                {enquiry && (
                <a class="btn btn-wa" href={enquiry} rel="noopener" target="_blank">
                  <ChatIcon />
                  {state === "out" ? "Ask when it's back" : "Enquire on WhatsApp"}
                </a>
                )}
              </p>
            )}
            <p class="cart-added" data-cart-added role="status" hidden>
              Added to your cart. <a href="/cart">View cart</a>
            </p>
            <p class="note">Price includes GST. Pick up from our showroom{shop.city ? ` in ${shop.city}` : ""}, or ask us about delivery.</p>

            {product.highlights.length > 0 && (
              <ul class="highlights">
                {product.highlights.map((h) => (
                  <li>{h}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {product.description && (
          <section class="block">
            <h2>About this product</h2>
            {product.description.split(/\n{2,}/).map((para) => (
              <p>{para}</p>
            ))}
          </section>
        )}

        {product.specs.length > 0 && (
          <section class="block">
            <h2>Specifications</h2>
            <dl class="specs">
              {product.specs.map((s) => (
                <div>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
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
      availability: product.variants.some((v) => v.stock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    };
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

