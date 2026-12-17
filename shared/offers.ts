// The daily offer pop-up: types and validation shared by the admin app, the Worker and the store.
import { z } from "zod";
import { IMAGE_KEY } from "./banners";
import { HERO_LINK } from "./hero";

export type OfferButton = "none" | "page" | "whatsapp";

export interface DailyOffer {
  id: number;
  uid: string;
  headline: string;
  subtext: string;
  code: string;
  imageKey: string;
  imageAlt: string;
  buttonKind: OfferButton;
  buttonLabel: string;
  link: string;
  isActive: boolean;
  /** Place among the live offers in the pop-up, 1 first. */
  sortOrder: number;
  showFrom: number | null;
  showUntil: number | null;
  updatedAt: number;
}

/** Most offers the owner can keep; delete old ones to add more. */
export const OFFER_MAX = 60;
/** Most offers in the pop-up at once; they show as slides. */
export const OFFER_LIVE_MAX = 3;
/** Positions the owner can give an offer (the database allows 1 to 9). */
export const OFFER_ORDER_MAX = 9;

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
// 2020-01-01 to 2100-01-01: catches a date typed in seconds, or with a wrong year.
const when = z.number().int().min(1_577_836_800_000, "Choose a valid date").max(4_102_444_800_000, "Choose a valid date").nullable();

export const offerInputSchema = z
  .object({
    headline: z.string().trim().min(1, "Enter a headline").max(80, "Keep this under 80 characters"),
    subtext: text(200),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .max(24, "Keep the code under 24 characters")
      .refine((v) => v === "" || /^[A-Z0-9-]+$/.test(v), "Use only letters, numbers and dashes"),
    imageKey: z.string().refine((v) => v === "" || IMAGE_KEY.test(v), "Upload the picture again"),
    imageAlt: text(160),
    buttonKind: z.enum(["none", "page", "whatsapp"]),
    buttonLabel: text(30),
    link: z.string().trim().refine((v) => v === "" || HERO_LINK.test(v), "Choose a page from the list"),
    isActive: z.boolean(),
    // Optional so an admin tab opened before this release can still save; the server keeps the
    // current position (or 1 for a new offer).
    sortOrder: z.number().int().min(1, "Choose a position").max(OFFER_ORDER_MAX, "Choose a position").optional(),
    showFrom: when,
    showUntil: when,
  })
  .refine((v) => v.showFrom === null || v.showUntil === null || v.showUntil > v.showFrom, { path: ["showUntil"], message: "End date must be after the start date" })
  .refine((v) => v.buttonKind !== "page" || v.link !== "", { path: ["link"], message: "Choose the page the button opens" })
  // A link only belongs with a page button; drop it otherwise so the database rule holds.
  .transform((v) => ({ ...v, link: v.buttonKind === "page" ? v.link : "" }));
export type OfferInput = z.infer<typeof offerInputSchema>;

export const createOfferSchema = z.intersection(offerInputSchema, z.object({ uid: z.string().min(8).max(64) }));
export const updateOfferSchema = z.intersection(offerInputSchema, z.object({ updatedAt: z.number().int() }));

/**
 * The offers that pop up at `now`, by the same rule as the store: switched on and inside their
 * dates, in the owner's order; on a tie the latest start first (no start date counts as the
 * oldest), then the newest. At most OFFER_LIVE_MAX.
 */
export function liveOffersOf<T extends Pick<DailyOffer, "id" | "isActive" | "sortOrder" | "showFrom" | "showUntil">>(offers: T[], now: number): T[] {
  const live = offers.filter((o) => o.isActive && (o.showFrom === null || o.showFrom <= now) && (o.showUntil === null || o.showUntil > now));
  live.sort((a, b) => a.sortOrder - b.sortOrder || (b.showFrom ?? -1) - (a.showFrom ?? -1) || b.id - a.id);
  return live.slice(0, OFFER_LIVE_MAX);
}
