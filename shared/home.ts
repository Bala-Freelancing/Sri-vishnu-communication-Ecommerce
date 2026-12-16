// Home page controls (New arrivals, the moving banner) and the admin dashboard:
// types and validation shared by the admin app and the Worker.
import { z } from "zod";
import type { BannerKind } from "./banners";

/** How many products the New arrivals row holds. */
export const NEW_ARRIVALS = 6;

/** A product as the home page controls list it. */
export interface HomePick {
  id: number;
  name: string;
  brand: string;
  status: "draft" | "published";
  imageSrc: string;
  /** Cheapest active version, or null when the product has no price yet. */
  pricePaise: number | null;
  spotlightFrom: number | null;
  spotlightUntil: number | null;
  updatedAt: number;
}

export interface ProductOption {
  id: number;
  name: string;
  brand: string;
  slug: string;
}

const ids = z.array(z.number().int().positive()).max(NEW_ARRIVALS, `At most ${NEW_ARRIVALS} products`);

export const newArrivalsSchema = z.object({
  ids: ids.refine((v) => new Set(v).size === v.length, "The same product is picked twice"),
  /** The list the page was showing: if it changed in another tab, the save is refused. */
  expected: z.array(z.number().int().positive()).max(50),
});

const when = z.number().int().min(1_577_836_800_000, "Choose a valid date").max(4_102_444_800_000, "Choose a valid date").nullable();

/** Put a product in the moving banner (spotlightFrom set) or take it out (both null). */
export const spotlightSetSchema = z.object({
  spotlightFrom: when,
  spotlightUntil: when,
  updatedAt: z.number().int(),
});

export type SpotlightStatus = "live" | "scheduled" | "ended" | "draft";

export function spotlightStatus(p: Pick<HomePick, "status" | "spotlightFrom" | "spotlightUntil">, now: number): SpotlightStatus {
  if (p.status !== "published") return "draft";
  if (p.spotlightFrom !== null && p.spotlightFrom > now) return "scheduled";
  if (p.spotlightUntil !== null && p.spotlightUntil <= now) return "ended";
  return "live";
}

// ---- Dashboard ----

export interface Tally {
  orders: number;
  valuePaise: number;
}

export interface DashboardDay {
  /** India date, "2026-12-10". */
  day: string;
  orders: number;
  valuePaise: number;
}

export interface Dashboard {
  /** Orders placed, not counting cancelled ones. */
  sales: { today: Tally; week: Tally; month: Tally };
  /** The last 30 India days, oldest first, days without orders included. */
  daily: DashboardDay[];
  /** Most-ordered products in the last 30 days (not cancelled). */
  topProducts: { productId: number; name: string; qty: number; valuePaise: number }[];
  health: {
    published: number;
    drafts: number;
    noPhoto: number;
    noPrice: number;
    outOfStock: number;
    lowStock: number;
    /** Top banner slides live now. `picked` false: the shop's category banners show instead. */
    banner: { picked: boolean; names: string[] };
    newArrivals: { picked: boolean; count: number };
    promo: { kind: BannerKind; headline: string } | null;
  };
}
