// The top banner on the home page: slides the owner adds in admin (a picture, or a product).
import { z } from "zod";
import { IMAGE_KEY } from "./banners";

export type HeroKind = "post" | "product";

export interface HeroSlide {
  id: number;
  uid: string;
  /** "post": a picture the owner uploads. "product": a product, drawn from its photo, name and price. */
  kind: HeroKind;
  productId: number | null;
  productName: string | null;
  /** Shown on the store only while the product is published. */
  productPublished: boolean;
  /** For a post, its wide picture; for a product, "" (the product photo is used). */
  imageKey: string;
  /** Optional picture for phones; "" uses the wide one. */
  imageTallKey: string;
  imageAlt: string;
  headline: string;
  subtext: string;
  buttonLabel: string;
  link: string;
  position: number;
  isActive: boolean;
  showFrom: number | null;
  showUntil: number | null;
  updatedAt: number;
}

/** Most slides the top banner shows at once; the rest wait their turn in the list. */
export const HERO_MAX_SHOWN = 8;
/** Most slides the owner can keep; delete old ones to add more. */
export const HERO_MAX = 30;

/**
 * Pages a post may link to: a product, category, collection or brand, or a few fixed pages.
 * Only paths on this site, so a banner can never send a customer somewhere else.
 */
export const HERO_LINK = /^\/(?:(?:products|category|collections|brands)\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\?q=[a-z0-9+]{1,40})?|products|pre-book|about|contact)$/;

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
// 2020-01-01 to 2100-01-01: catches a date typed in seconds, or with a wrong year.
const when = z.number().int().min(1_577_836_800_000, "Choose a valid date").max(4_102_444_800_000, "Choose a valid date").nullable();
const imageKey = z.string().refine((v) => v === "" || IMAGE_KEY.test(v), "Upload the picture again");

export const heroInputSchema = z
  .object({
    productId: z.number().int().positive().nullable(),
    imageKey,
    imageTallKey: imageKey,
    imageAlt: text(160),
    headline: text(80),
    subtext: text(160),
    buttonLabel: text(30),
    link: z.string().trim().refine((v) => v === "" || HERO_LINK.test(v), "Choose a page from the list"),
    isActive: z.boolean(),
    showFrom: when,
    showUntil: when,
  })
  .refine((v) => v.showFrom === null || v.showUntil === null || v.showUntil > v.showFrom, {
    path: ["showUntil"],
    message: "Hide date must be after the show date",
  });
export type HeroInput = z.infer<typeof heroInputSchema>;

export const createHeroSchema = z.intersection(heroInputSchema, z.object({ uid: z.string().min(8).max(64), kind: z.enum(["post", "product"]) }));
export const updateHeroSchema = z.intersection(heroInputSchema, z.object({ updatedAt: z.number().int() }));
export const heroOrderSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(HERO_MAX) });

/**
 * What each kind needs, checked on both sides: a post needs its wide picture and no product;
 * a product slide needs its product, and links to the product page itself.
 * Returns field errors, empty when the slide is complete.
 */
export function heroProblems(kind: HeroKind, v: Pick<HeroInput, "productId" | "imageKey" | "imageTallKey" | "link">): Record<string, string[]> {
  if (kind === "post") {
    if (v.imageKey === "") return { imageKey: ["Choose the wide picture"] };
    if (v.productId !== null) return { productId: ["A picture banner has no product; use a product banner instead"] };
    return {};
  }
  if (v.productId === null) return { productId: ["Choose a product"] };
  if (v.imageKey !== "" || v.imageTallKey !== "") return { imageKey: ["A product banner uses the product's own photo"] };
  if (v.link !== "") return { link: ["A product banner links to its product"] };
  return {};
}
