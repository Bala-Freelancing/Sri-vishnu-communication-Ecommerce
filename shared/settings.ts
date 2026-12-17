// Shop details: validation shared by the admin form and the Worker.
import { z } from "zod";
import { whatsAppNumber } from "./india";

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);

const httpsUrl = z
  .string()
  .trim()
  .max(500, "This link is too long")
  .refine((v) => {
    if (v === "") return true;
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Paste a full link starting with https://");

/**
 * A link to the shop's page on one social site: https, on that site, and kept without the
 * tracking part a shared link carries (`?s=21`, `?igsh=…`, `#…`). Empty means none.
 */
const socialUrl = (site: string, hosts: string[]) =>
  z
    .string()
    .trim()
    .max(500, "This link is too long")
    .transform((v, ctx) => {
      if (v === "") return "";
      let url: URL;
      try {
        url = new URL(v);
      } catch {
        url = new URL("http://invalid");
      }
      const host = url.hostname.replace(/^(www|m|mobile)\./, "");
      if (url.protocol !== "https:" || !hosts.includes(host) || url.pathname === "/") {
        ctx.addIssue({ code: "custom", message: `Paste the link to the shop's ${site} page, starting with https://` });
        return z.NEVER;
      }
      url.search = "";
      url.hash = "";
      return url.toString();
    });

const coordinate = (min: number, max: number) =>
  z.number().min(min, "Not a valid map position").max(max, "Not a valid map position").nullable();

export const shopSettingsInputSchema = z.object({
  shopName: z.string().trim().min(1, "Enter the shop name").max(80, "Keep this under 80 characters"),
  tagline: text(120),
  whatsappNumber: z
    .string()
    .trim()
    .max(20)
    .transform((v, ctx) => {
      if (v === "") return "";
      const n = whatsAppNumber(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number" });
        return z.NEVER;
      }
      return n;
    }),
  phone: text(20).regex(/^[0-9+\-\s]*$/, "Use digits, spaces, + or - only"),
  email: z.union([z.literal(""), z.string().trim().max(120).pipe(z.email("Enter a valid email address"))]),
  addressLine: text(200),
  city: text(60),
  district: text(60),
  state: text(60),
  pincode: z.string().trim().regex(/^([1-9]\d{5})?$/, "Pincode is 6 digits"),
  openingHours: text(120),
  mapUrl: httpsUrl,
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
  instagramUrl: socialUrl("Instagram", ["instagram.com"]),
  facebookUrl: socialUrl("Facebook", ["facebook.com", "fb.com"]),
  // Optional so an admin tab opened before this field existed can still save (the link is kept).
  xUrl: socialUrl("X (Twitter)", ["x.com", "twitter.com"]).optional(),
  /** Brands in the home page strip, separated by commas. */
  showroomBrands: text(600).refine((v) => splitBrands(v).every((b) => b.length <= 40), "Keep each brand under 40 characters"),
  /** The `updatedAt` the form was loaded with; a mismatch means someone else saved first. */
  updatedAt: z.number().int().nonnegative(),
});
export type ShopSettingsInput = z.input<typeof shopSettingsInputSchema>;

export interface ShopSettings {
  shopName: string;
  tagline: string;
  /** 91 + 10 digits, or "" when not set. */
  whatsappNumber: string;
  phone: string;
  email: string;
  addressLine: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  openingHours: string;
  mapUrl: string;
  latitude: number | null;
  longitude: number | null;
  instagramUrl: string;
  facebookUrl: string;
  /** The shop's X (Twitter) page. */
  xUrl: string;
  showroomBrands: string;
  updatedAt: number;
}

/** "Samsung, LG,  Sony," -> ["Samsung", "LG", "Sony"]: commas or new lines, blanks dropped. */
export function splitBrands(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((b) => b.trim())
    .filter(Boolean);
}

/** One-line address for display, skipping empty parts. */
export function formatAddress(s: Pick<ShopSettings, "addressLine" | "city" | "district" | "state" | "pincode">): string {
  const cityLine = [s.city, s.district].filter(Boolean).join(", ");
  const stateLine = [s.state, s.pincode].filter(Boolean).join(" ");
  return [s.addressLine, cityLine, stateLine].filter(Boolean).join(", ");
}
