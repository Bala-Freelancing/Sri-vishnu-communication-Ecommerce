import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyFilters, PRICE_RANGES, type ProductSummary } from "../shared/catalogue";
import { app } from "../worker/app";
import { PAGE_SIZE } from "../worker/store/catalogue-pages";
import { createTestContext, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
const now = Date.now();
let n = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  // Mobiles (category 1): three brands, prices across the bands, one out of stock.
  await add("Samsung Galaxy A16", "Samsung", 1_299_900, 4);
  await add("Samsung Galaxy S25", "Samsung", 7_499_900, 4);
  await add("Vivo T4", "Vivo", 2_199_900, 0);
  await add("Apple iPhone 17 Pro", "Apple", 13_490_000, 2);
});
afterAll(async () => {
  await ctx.dispose();
});

async function add(name: string, brand: string, price: number, stock: number, category = 1) {
  const k = ++n;
  const p = await ctx.env.DB.prepare(
    `INSERT INTO products (uid, slug, name, brand, category_id, status, created_at, updated_at, highlights, specs)
     VALUES (?1, ?2, ?3, ?4, ?5, 'published', ?6, ?6, '[]', '[]') RETURNING id`,
  )
    .bind(`list-uid-${k}-xxxx`, `list-product-${k}`, name, brand, category, now + k)
    .first<{ id: number }>();
  await ctx.env.DB.prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, is_active, updated_at) VALUES (?1, 'One', ?2, ?2, ?3, 0, 1, ?4)")
    .bind(p!.id, price, stock, now)
    .run();
}
const get = async (path: string) => (await app.request(`${ORIGIN}${path}`, {}, ctx.env)).text();
const names = (html: string) => [...html.matchAll(/<h3 class="card-name"><a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);

describe("list filters", () => {
  it("shows a result count and sort links above the grid, with brand, price and stock filters and their counts", async () => {
    const html = await get("/category/mobiles");
    expect(html).toContain('<p class="list-count" role="status">4 products</p>');
    expect(html.indexOf('class="sort-links"')).toBeLessThan(html.indexOf('class="grid"'));
    const brandFilter = html.slice(html.indexOf('aria-label="Brand"'), html.indexOf('aria-label="Price"'));
    expect(brandFilter).toContain('href="/category/mobiles?brand=samsung"');
    expect(brandFilter).toMatch(/Samsung<span class="filter-count">2<\/span>/);
    // Only bands that have products are offered.
    expect(html).toContain('href="/category/mobiles?price=10k-25k"');
    expect(html).not.toContain("price=under-10k");
    expect(html).toContain('href="/category/mobiles?stock=in"');
    // A card names the brand.
    expect(html).toContain('<p class="card-brand">Vivo</p>');
    // Filters fold away on phones without JavaScript too.
    expect(html).toContain('<details class="filters-box">');
  });

  it("combines filters, shows them as removable chips with Clear all, and keeps them out of Google", async () => {
    const html = await get("/category/mobiles?brand=samsung&price=50k-1l");
    expect(names(html)).toEqual(["Samsung Galaxy S25"]);
    expect(html).toContain("1 product</p>");
    expect(html).toContain('href="/category/mobiles?price=50k-1l" rel="nofollow">Samsung');
    expect(html).toContain('href="/category/mobiles?brand=samsung" rel="nofollow">₹50,000 – ₹1,00,000');
    expect(html).toContain('<a class="clear-all" href="/category/mobiles" rel="nofollow">Clear all</a>');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"');

    const inStock = await get("/category/mobiles?stock=in");
    expect(names(inStock)).not.toContain("Vivo T4");
    expect(names(inStock)).toHaveLength(3);
    // Sorting keeps the filters.
    const sorted = await get("/category/mobiles?stock=in&sort=price-high");
    expect(names(sorted)).toEqual(["Apple iPhone 17 Pro", "Samsung Galaxy S25", "Samsung Galaxy A16"]);
    expect(sorted).toContain('href="/category/mobiles?stock=in&amp;sort=price-low"');
  });

  it("says so when the filters leave nothing, and ignores unknown values", async () => {
    const none = await get("/category/mobiles?brand=apple&price=under-10k");
    expect(none).toContain("No products match these filters.");
    expect(none).toContain('<a href="/category/mobiles">Clear the filters</a>');
    const junk = await get("/category/mobiles?brand=%3Cscript%3E&price=free");
    expect(names(junk)).toHaveLength(4);
  });

  it("shows the first page and a Show more link that lands on the new products", async () => {
    for (let i = 0; i < PAGE_SIZE; i += 1) await add(`Bulk TV ${i}`, "Sony", 3_000_000 + i, 1, 3);
    const first = await get("/category/smart-tvs");
    expect(names(first)).toHaveLength(PAGE_SIZE);
    // Exactly one page: no Show more yet.
    expect(first).not.toContain("Show more products");
    await add("Bulk TV last", "Sony", 3_100_000, 1, 3);
    const more = await get("/category/smart-tvs");
    expect(more).toContain('href="/category/smart-tvs?page=2#more"');
    expect(more).toContain(`Showing ${PAGE_SIZE} of ${PAGE_SIZE + 1}`);
    const two = await get("/category/smart-tvs?page=2");
    expect(names(two)).toHaveLength(PAGE_SIZE + 1);
    expect(two).toContain('<article class="card" id="more">');
    expect(two).not.toContain("Show more products");
  });

  it("matches products to price bands by their from-price", () => {
    const card = (fromPricePaise: number, inStock = true) => ({ fromPricePaise, inStock, brand: "X" }) as ProductSummary;
    const band = PRICE_RANGES.find((r) => r.key === "10k-25k")!;
    expect(applyFilters([card(999_999), card(1_000_000), card(2_499_999), card(2_500_000), card(0)], { brand: null, price: band, inStock: false }).map((c) => c.fromPricePaise)).toEqual([1_000_000, 2_499_999]);
  });
});
