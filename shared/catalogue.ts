// Catalogue types and helpers shared by the store pages, the admin and the Worker.
import { discountPercent } from "./money";

export interface Category {
  id: number;
  slug: string;
  name: string;
  blurb: string;
}

export interface Variant {
  id: number;
  label: string;
  mrpPaise: number;
  pricePaise: number;
  stock: number;
  /** False while the stock is a placeholder the owner has not set or confirmed. */
  stockChecked: boolean;
}

export interface Colour {
  id: number;
  name: string;
  swatch: string;
}

export interface ProductImage {
  id: number;
  colourId: number | null;
  src: string;
  alt: string;
}

export interface SpecRow {
  label: string;
  value: string;
}

/** What a product card in a list needs. */
export interface ProductSummary {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  categorySlug: string;
  categoryName: string;
  brand: string;
  imageSrc: string;
  imageAlt: string;
  variantCount: number;
  /** Cheapest selling price among in-stock variants (or among all, if none in stock). */
  fromPricePaise: number;
  /** MRP of that same cheapest variant. */
  fromMrpPaise: number;
  /** Some version is in stock by a count the owner set or confirmed (the "In stock" filter). */
  inStock: boolean;
  /** Some version can be ordered (any stock above 0, confirmed or not). */
  orderable: boolean;
}

export interface ProductDetail {
  id: number;
  slug: string;
  name: string;
  brand: string;
  tagline: string;
  description: string;
  highlights: string[];
  specs: SpecRow[];
  category: Category;
  variants: Variant[];
  colours: Colour[];
  images: ProductImage[];
  updatedAt: number;
}

/** A brand as the store lists it: "Redmi", "redmi" and "REDMI " are one brand. */
export interface Brand {
  slug: string;
  name: string;
  count: number;
}

/** URL form of a brand name, e.g. "LG Electronics" -> "lg-electronics". Empty for names with no letters or digits. */
export function brandSlug(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type StockState = "in_stock" | "low" | "out";

/** Stock at or below this is shown as "Only a few left". */
export const LOW_STOCK_AT = 3;

export function stockState(stock: number): StockState {
  if (stock <= 0) return "out";
  return stock <= LOW_STOCK_AT ? "low" : "in_stock";
}

export const stockLabel: Record<StockState, string> = {
  in_stock: "In stock",
  low: "Only a few left",
  out: "Out of stock",
};

export function offerPercent(v: Pick<Variant, "mrpPaise" | "pricePaise">): number {
  return discountPercent(v.mrpPaise, v.pricePaise);
}

/** Variant to preselect: the one asked for if it exists, else the cheapest in stock, else the first. */
export function pickVariant(variants: Variant[], wantedId?: number): Variant | undefined {
  const wanted = variants.find((v) => v.id === wantedId);
  if (wanted) return wanted;
  const inStock = variants.filter((v) => v.stock > 0);
  const pool = inStock.length ? inStock : variants;
  return pool.reduce<Variant | undefined>((best, v) => (!best || v.pricePaise < best.pricePaise ? v : best), undefined);
}

/** Pictures to show for a colour: that colour's own, else the shared ones. */
export function imagesForColour(images: ProductImage[], colourId: number | null): ProductImage[] {
  if (colourId !== null) {
    const own = images.filter((i) => i.colourId === colourId);
    if (own.length) return own;
  }
  const shared = images.filter((i) => i.colourId === null);
  return shared.length ? shared : images;
}

/** Slug for a product name: "Redmi Note 14 Pro+ 5G" -> "redmi-note-14-pro-plus-5g". */
export function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/g, "");
  return s || "product";
}

/**
 * Home page collections. A collection with one category links to that category's page;
 * one with several gets its own page at /collections/<slug>.
 */
export const COLLECTIONS = [
  { slug: "mobiles", name: "Mobiles", categories: ["mobiles"] },
  { slug: "smart-tvs", name: "Smart TVs", categories: ["smart-tvs"] },
  { slug: "home-appliances", name: "Home Appliances", categories: ["refrigerators", "washing-machines", "air-conditioners", "kitchen-appliances"] },
  { slug: "wearables", name: "Audio & wearables", categories: ["audio-wearables"] },
  { slug: "gadgets", name: "Gadgets & others", categories: ["tablets", "accessories"] },
] as const;
export type Collection = (typeof COLLECTIONS)[number];
/**
 * Kinds of product inside a category, told apart by the words in the product's name or tagline
 * (the catalogue has no field for them). `/category/audio-wearables?type=smartwatches` lists the
 * watches; "audio" is everything in the category that is not a watch.
 */
export const CATEGORY_TYPES = [
  { category: "audio-wearables", slug: "audio", name: "Audio", words: "watch", without: true },
  { category: "audio-wearables", slug: "smartwatches", name: "Smartwatches", words: "watch", without: false },
  { category: "kitchen-appliances", slug: "air-fryers", name: "Air fryers", words: "air fryer", without: false },
] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];
export const categoryTypes = (categorySlug: string) => CATEGORY_TYPES.filter((t) => t.category === categorySlug);

export const collectionHref = (c: Collection) => (c.categories.length === 1 ? `/category/${c.categories[0]}` : `/collections/${c.slug}`);

/** A product in the home page spotlight, priced from its best version. */
export interface SpotlightProduct {
  id: number;
  slug: string;
  name: string;
  brand: string;
  tagline: string;
  highlights: string[];
  variantId: number;
  pricePaise: number;
  mrpPaise: number;
  stock: number;
  imageSrc: string;
  imageAlt: string;
}

/** Most products the spotlight shows at once. */
export const SPOTLIGHT_MAX = 6;
/** How many of the newest products fill the spotlight when the owner has picked none. */
export const SPOTLIGHT_FALLBACK = 4;

/** Price bands for the list filters, on the "from" price (the cheapest version), in paise. */
export const PRICE_RANGES = [
  { key: "under-10k", label: "Under ₹10,000", min: 0, max: 1_000_000 },
  { key: "10k-25k", label: "₹10,000 – ₹25,000", min: 1_000_000, max: 2_500_000 },
  { key: "25k-50k", label: "₹25,000 – ₹50,000", min: 2_500_000, max: 5_000_000 },
  { key: "50k-1l", label: "₹50,000 – ₹1,00,000", min: 5_000_000, max: 10_000_000 },
  { key: "over-1l", label: "Over ₹1,00,000", min: 10_000_000, max: Number.MAX_SAFE_INTEGER },
] as const;
export type PriceRange = (typeof PRICE_RANGES)[number];

/** The filters a product list can carry in its address (all optional). */
export interface ListFilters {
  brand: string | null;
  price: PriceRange | null;
  inStock: boolean;
}

/** Products passing the filters. A product with no price yet never matches a price band. */
export function applyFilters(products: ProductSummary[], f: ListFilters, skip?: keyof ListFilters): ProductSummary[] {
  return products.filter(
    (p) =>
      (skip === "brand" || !f.brand || brandSlug(p.brand) === f.brand) &&
      (skip === "price" || !f.price || (p.fromPricePaise > 0 && p.fromPricePaise >= f.price.min && p.fromPricePaise < f.price.max)) &&
      (skip === "inStock" || !f.inStock || p.inStock),
  );
}
