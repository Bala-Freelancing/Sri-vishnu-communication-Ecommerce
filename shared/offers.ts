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
  showFrom: number | null;
  showUntil: number | null;
  updatedAt: number;
}

/** Most offers the owner can keep; delete old ones to add more. */
export const OFFER_MAX = 60;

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
 * The offer that pops up at `now`, by the same rule as the store: switched on and inside its dates,
 * the latest start winning (no start date counts as the oldest), then the newest.
 */
export function liveOfferOf<T extends Pick<DailyOffer, "id" | "isActive" | "showFrom" | "showUntil">>(offers: T[], now: number): T | null {
  const live = offers.filter((o) => o.isActive && (o.showFrom === null || o.showFrom <= now) && (o.showUntil === null || o.showUntil > now));
  live.sort((a, b) => (b.showFrom ?? -1) - (a.showFrom ?? -1) || b.id - a.id);
  return live[0] ?? null;
}
