// Home page banners: types and validation shared by the admin app, the Worker and the store.
import { z } from "zod";

export const IMAGE_KEY = /^[0-9a-f]{32}\.(jpg|png|webp)$/;
export const VIDEO_KEY = /^[0-9a-f]{32}\.(mp4|webm)$/;
/** Names the public /media route will serve. */
export const MEDIA_KEY = /^[0-9a-f]{32}\.(jpg|png|webp|mp4|webm)$/;
/** At most this many live banners are shown on the home page. */
export const MAX_SHOWN = 5;

export type BannerKind = "banner" | "launch";

export interface Banner {
  id: number;
  /** "banner": an ordinary product banner. "launch": a new model, with launch date, video and Book now. */
  kind: BannerKind;
  uid: string;
  headline: string;
  subtext: string;
  launchAt: number | null;
  productId: number | null;
  productName: string | null;
  theme: "light" | "dark";
  imageKey: string;
  imageAlt: string;
  /** Optional launch video; "" for none. */
  videoKey: string;
  position: number;
  isActive: boolean;
  showFrom: number | null;
  showUntil: number | null;
  updatedAt: number;
}

export type BannerStatus = "live" | "scheduled" | "expired" | "hidden";

/** Where a banner stands at `now`: what the owner sees in the list, and what the store shows. */
export function bannerStatus(b: Pick<Banner, "isActive" | "showFrom" | "showUntil">, now: number): BannerStatus {
  if (!b.isActive) return "hidden";
  if (b.showFrom !== null && b.showFrom > now) return "scheduled";
  if (b.showUntil !== null && b.showUntil <= now) return "expired";
  return "live";
}

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
// 2020-01-01 to 2100-01-01: catches a date typed in seconds, or with a wrong year.
const when = z.number().int().min(1_577_836_800_000, "Choose a valid date").max(4_102_444_800_000, "Choose a valid date").nullable();

export const bannerInputSchema = z
  .object({
    headline: z.string().trim().min(1, "Enter a headline").max(80, "Keep this under 80 characters"),
    subtext: text(200),
    launchAt: when,
    productId: z.number().int().positive().nullable(),
    theme: z.enum(["light", "dark"]),
    imageKey: z.string().refine((v) => v === "" || IMAGE_KEY.test(v), "Upload the picture again"),
    imageAlt: text(160),
    videoKey: z.string().refine((v) => v === "" || VIDEO_KEY.test(v), "Upload the video again").default(""),
    isActive: z.boolean(),
    showFrom: when,
    showUntil: when,
  })
  .refine((v) => v.showFrom === null || v.showUntil === null || v.showUntil > v.showFrom, {
    path: ["showUntil"],
    message: "Hide date must be after the show date",
  });
export type BannerInput = z.infer<typeof bannerInputSchema>;

export const createBannerSchema = z.intersection(bannerInputSchema, z.object({ uid: z.string().min(8).max(64), kind: z.enum(["banner", "launch"]).default("banner") }));
export const updateBannerSchema = z.intersection(bannerInputSchema, z.object({ updatedAt: z.number().int() }));

export const bannerOrderSchema = z.object({ kind: z.enum(["banner", "launch"]).default("banner"), ids: z.array(z.number().int().positive()).min(1).max(50) });

/** Largest picture the Worker accepts (the admin resizes before upload, so real files are far smaller). */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export interface UploadedImage {
  key: string;
  url: string;
}

/** Largest launch video the Worker accepts. About 30 seconds of 1080p MP4 fits comfortably. */
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
