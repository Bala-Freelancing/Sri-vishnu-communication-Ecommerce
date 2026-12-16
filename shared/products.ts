// Product admin: types and validation shared by the admin app and the Worker.
import { z } from "zod";
import { PRODUCT_KINDS, type ProductKind, type SpecRow } from "./catalogue";

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const LIMITS = { variants: 20, colours: 12, highlights: 12, specs: 40, images: 8 } as const;

/** A product photo's storage name: 32 hex characters and a picture extension (no video). */
export const IMAGE_KEY = /^[0-9a-f]{32}\.(jpg|png|webp)$/;

/** A product photo as the admin edits it. The first one is the main photo. */
export interface AdminImage {
  key: string;
  alt: string;
}

export interface AdminVariant {
  id: number;
  label: string;
  mrpPaise: number;
  pricePaise: number;
  stock: number;
  /** The owner entered or checked this MRP, so the store shows it with the discount. */
  mrpChecked: boolean;
}

export interface AdminColour {
  id: number;
  name: string;
  swatch: string;
}

export interface AdminProduct {
  id: number;
  uid: string;
  slug: string;
  name: string;
  categoryId: number;
  /** Kind inside the category (Audio, Smartwatches, Air fryers), "" for none. */
  kind: ProductKind;
  brand: string;
  tagline: string;
  description: string;
  highlights: string[];
  specs: SpecRow[];
  status: "draft" | "published";
  variants: AdminVariant[];
  colours: AdminColour[];
  images: AdminImage[];
  /** Shown in the home page spotlight from this time (ms UTC); null = not in the spotlight. */
  spotlightFrom: number | null;
  /** …until this time; null = until switched off. */
  spotlightUntil: number | null;
  createdAt: number;
  updatedAt: number;
}

/** A line in the product list. */
export interface ProductRow {
  id: number;
  slug: string;
  name: string;
  categoryName: string;
  status: "draft" | "published";
  variantCount: number;
  /** Cheapest selling price, or null when the product has no versions yet. */
  fromPricePaise: number | null;
  totalStock: number;
  updatedAt: number;
}

const paise = z.number().int("Enter a whole number of paise").min(1, "Enter an amount").max(100_000_000, "That amount is too large");

export const variantInputSchema = z
  .object({
    /** null for a version that is not saved yet. */
    id: z.number().int().positive().nullable(),
    label: z.string().trim().min(1, "Enter a name, such as 8 GB + 128 GB").max(60, "Keep this under 60 characters"),
    mrpPaise: paise,
    pricePaise: paise,
    stock: z.number().int("Enter a whole number").min(0, "Stock cannot be below 0").max(100_000, "That is too many"),
    /** Ticked on the form: the MRP is checked. Left out by older admin pages (then a changed price or MRP counts as checked). */
    mrpChecked: z.boolean().optional(),
  })
  .refine((v) => v.pricePaise <= v.mrpPaise, { path: ["pricePaise"], message: "Selling price cannot be higher than the MRP" });

export const colourInputSchema = z.object({
  id: z.number().int().positive().nullable(),
  name: z.string().trim().min(1, "Enter a colour name").max(40, "Keep this under 40 characters"),
  swatch: z.string().regex(/^(#[0-9a-fA-F]{6})?$/, "Choose a colour"),
});

const duplicates = (values: string[]) => new Set(values.map((v) => v.toLowerCase())).size !== values.length;

const when = z.number().int().min(1_577_836_800_000, "Choose a valid date").max(4_102_444_800_000, "Choose a valid date").nullable();

export const productInputSchema = z.object({
  name: z.string().trim().min(1, "Enter the product name").max(120, "Keep this under 120 characters"),
  categoryId: z.number().int().positive("Choose a category"),
  /** Left out by older admin pages: then a new product has no kind and a saved one keeps its kind. */
  kind: z.enum(PRODUCT_KINDS, { message: "Choose a kind from the list" }).optional(),
  brand: z.string().trim().min(1, "Enter the brand").max(40, "Keep this under 40 characters"),
  tagline: z.string().trim().max(160, "Keep this under 160 characters"),
  description: z.string().trim().max(4000, "Keep this under 4000 characters"),
  highlights: z.array(z.string().trim().min(1).max(120, "Keep each highlight under 120 characters")).max(LIMITS.highlights, `At most ${LIMITS.highlights} highlights`),
  specs: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Enter a label").max(40, "Keep labels under 40 characters"),
        value: z.string().trim().min(1, "Enter a value").max(120, "Keep values under 120 characters"),
      }),
    )
    .max(LIMITS.specs, `At most ${LIMITS.specs} specification rows`),
  status: z.enum(["draft", "published"]),
  variants: z
    .array(variantInputSchema)
    .max(LIMITS.variants, `At most ${LIMITS.variants} versions`)
    .refine((v) => !duplicates(v.map((x) => x.label)), "Each version needs a different name"),
  colours: z
    .array(colourInputSchema)
    .max(LIMITS.colours, `At most ${LIMITS.colours} colours`)
    .refine((v) => !duplicates(v.map((x) => x.name)), "Each colour needs a different name"),
  /** Left out by admin pages older than photo support: then the saved photos stay as they are. */
  images: z
    .array(
      z.object({
        key: z.string().regex(IMAGE_KEY, "Upload the photo again"),
        alt: z.string().trim().max(120, "Keep the description under 120 characters"),
      }),
    )
    .max(LIMITS.images, `At most ${LIMITS.images} photos`)
    .refine((v) => !duplicates(v.map((x) => x.key)), "The same photo is added twice")
    .optional(),
  /** Home page spotlight window. Left out by older admin pages: then it stays as it is. */
  spotlightFrom: when.optional(),
  spotlightUntil: when.optional(),
});
/** The spotlight end must come after its start, and needs a start. */
export function spotlightProblem(v: { spotlightFrom?: number | null | undefined; spotlightUntil?: number | null | undefined }): string | null {
  if (v.spotlightUntil === null || v.spotlightUntil === undefined) return null;
  if (v.spotlightFrom === null || v.spotlightFrom === undefined) return "Choose when the spotlight starts";
  return v.spotlightUntil > v.spotlightFrom ? null : "The end must be after the start";
}

export type ProductInput = z.infer<typeof productInputSchema>;

export const createProductSchema = z.intersection(
  productInputSchema,
  z.object({
    uid: z.string().min(8).max(64),
    slug: z.string().min(1).max(90).regex(SLUG, "Use lowercase letters, numbers and dashes"),
  }),
);
export const updateProductSchema = z.intersection(productInputSchema, z.object({ updatedAt: z.number().int() }));
