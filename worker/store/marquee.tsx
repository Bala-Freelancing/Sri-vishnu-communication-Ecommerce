/** @jsxImportSource hono/jsx */
import type { FC } from "hono/jsx";
import type { ProductSummary } from "../../shared/catalogue";
import { formatRupees } from "../../shared/money";

/** Most products the moving strip carries. Keeps the home page light even for a big catalogue. */
export const MARQUEE_LIMIT = 60;

/**
 * A slow, endless strip of every product. Pure CSS (the store CSP forbids inline
 * scripts and styles): the list is printed twice and the track slides by exactly one
 * copy. The second copy is hidden from screen readers and the keyboard. With reduced
 * motion the strip stops and can be scrolled by hand.
 */
export const ProductMarquee: FC<{ products: ProductSummary[] }> = ({ products }) => {
  if (products.length === 0) return null;
  // Speed by length (no inline styles): about 4 seconds per product.
  const size = products.length <= 8 ? "s" : products.length <= 20 ? "m" : products.length <= 40 ? "l" : "xl";
  const row = (copy: boolean) => (
    <ul class="marquee-row" aria-hidden={copy ? "true" : undefined}>
      {products.map((p, i) => (
        <li>
          <a href={`/products/${p.slug}`} tabindex={copy ? -1 : undefined}>
            <span class="marquee-pic">
              {p.imageSrc ? (
                <img src={p.imageSrc} alt={copy ? "" : p.imageAlt || p.name} width={240} height={240} loading={!copy && i < 4 ? "eager" : "lazy"} decoding="async" />
              ) : (
                <span class="marquee-none">{p.name.slice(0, 1)}</span>
              )}
            </span>
            <span class="marquee-name">{p.name}</span>
            {p.fromPricePaise > 0 && <span class="marquee-price">{p.variantCount > 1 ? "From " : ""}{formatRupees(p.fromPricePaise)}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <section class={`marquee marquee-${size}`} aria-label="Products in the showroom">
      <div class="marquee-track">
        {row(false)}
        {row(true)}
      </div>
    </section>
  );
};
