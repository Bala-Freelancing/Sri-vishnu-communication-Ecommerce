import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../worker/app";
import { createTestContext, ORIGIN, type TestContext } from "./helpers";

let ctx: TestContext;
const now = Date.now();
let n = 0;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.dispose();
});

async function add(name: string, brand: string, o: { specs?: { label: string; value: string }[]; description?: string; colour?: string; category?: number } = {}) {
  const k = ++n;
  const p = await ctx.env.DB.prepare(
    `INSERT INTO products (uid, slug, name, brand, category_id, description, status, created_at, updated_at, highlights, specs)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'published', ?7, ?7, '[]', ?8) RETURNING id`,
  )
    .bind(`page-uid-${k}-xxxx`, `page-product-${k}`, name, brand, o.category ?? 1, o.description ?? "", now + k, JSON.stringify(o.specs ?? []))
    .first<{ id: number }>();
  await ctx.env.DB.prepare("INSERT INTO product_variants (product_id, label, mrp_paise, price_paise, stock, position, is_active, updated_at) VALUES (?1, '8 GB + 256 GB', 3199900, 2899900, 10, 0, 1, ?2)")
    .bind(p!.id, now)
    .run();
  if (o.colour) await ctx.env.DB.prepare("INSERT INTO product_colours (product_id, name, swatch, position) VALUES (?1, ?2, '', 0)").bind(p!.id, o.colour).run();
  return `page-product-${k}`;
}
const page = async (slug: string) => (await app.request(`${ORIGIN}/products/${slug}`, {}, ctx.env)).text();

describe("product page", () => {
  it("names the one version and colour being ordered, and says when details are still to be confirmed", async () => {
    const slug = await add("Redmi Note 14 Pro 5G", "Redmi", { colour: "Blue" });
    const html = await page(slug);
    expect(html).toContain('<dl class="buy-config"><div><dt>Version</dt><dd>8 GB + 256 GB</dd></div><div><dt>Colour</dt><dd>Blue</dd></div></dl>');
    expect(html).toContain("The full description of this product is being confirmed.");
    expect(html).toContain("Specifications for this model are being confirmed.");
    expect(html).toContain("<summary>Warranty</summary>");
    expect(html).toContain("Covered by the manufacturer&#39;s warranty on the brand&#39;s own terms.");
  });

  it("shows the model number and the stated warranty from the specifications", async () => {
    const slug = await add("Haier 9 kg Front Load", "Haier", {
      category: 6,
      description: "A front loader.",
      specs: [
        { label: "Model", value: "HW90-DM14959CBKU1" },
        { label: "Warranty (Haier India)", value: "4 years comprehensive, 12 years on motor" },
      ],
    });
    const html = await page(slug);
    expect(html).toContain('<p class="buy-model">Model HW90-DM14959CBKU1</p>');
    expect(html).toContain("4 years comprehensive, 12 years on motor, on the manufacturer&#39;s terms.");
    expect(html).not.toContain("being confirmed");
  });

  it("suggests up to four products from the same category, the same brand first, never itself", async () => {
    const self = await add("Redmi Note 15", "Redmi");
    for (const [name, brand] of [["Samsung A1", "Samsung"], ["Samsung A2", "Samsung"], ["Vivo X", "Vivo"], ["Redmi 15C", "Redmi"], ["Oppo Y", "Oppo"]]) await add(name!, brand!);
    const html = await page(self);
    const related = html.slice(html.indexOf('class="section related"'));
    const names = [...related.matchAll(/<h3 class="card-name"><a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    expect(names).toHaveLength(4);
    expect(names).not.toContain("Redmi Note 15");
    expect(names.slice(0, 2).sort()).toEqual(["Redmi 15C", "Redmi Note 14 Pro 5G"]);
    expect(related).toContain("More in Mobiles");
  });
});
