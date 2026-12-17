import type { Context } from "hono";
import type { ShopSettings } from "../../shared/settings";
import { formatAddress } from "../../shared/settings";
import type { AppEnv } from "../types";

export interface SiteInfo {
  /** Origin used for canonical links, Open Graph and the sitemap. */
  origin: string;
  /** True on hosts other than SITE_URL (e.g. workers.dev): keep them out of search results. */
  noindex: boolean;
}

/**
 * Reads SITE_URL. A malformed value throws (a loud 500 on every page) rather
 * than quietly publishing canonical links to the wrong address.
 */
export function siteInfo(c: Context<AppEnv>): SiteInfo {
  const requestOrigin = new URL(c.req.url).origin;
  const configured = (c.env.SITE_URL ?? "").trim();
  if (!configured) return { origin: requestOrigin, noindex: false };
  let site: URL;
  try {
    site = new URL(configured);
  } catch {
    throw new Error("SITE_URL must be a full address like https://www.example.in");
  }
  if (site.protocol !== "https:" && site.hostname !== "localhost") {
    throw new Error("SITE_URL must start with https://");
  }
  return { origin: site.origin, noindex: site.origin !== requestOrigin };
}

/**
 * JSON for an inline <script type="application/ld+json">. Escapes the
 * characters that could close the script element or break the HTML parser,
 * so shop details typed in the admin can never inject markup.
 */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** schema.org LocalBusiness data for the shop, included on every store page. */
export function localBusinessJsonLd(shop: ShopSettings, origin: string): Record<string, unknown> {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ElectronicsStore",
    "@id": `${origin}/#store`,
    name: shop.shopName,
    url: `${origin}/`,
    address: {
      "@type": "PostalAddress",
      ...(shop.addressLine && { streetAddress: shop.addressLine }),
      ...(shop.city && { addressLocality: shop.city }),
      ...(shop.state && { addressRegion: shop.state }),
      ...(shop.pincode && { postalCode: shop.pincode }),
      addressCountry: "IN",
    },
  };
  if (shop.tagline) data.description = shop.tagline;
  if (shop.phone) data.telephone = shop.phone;
  else if (shop.whatsappNumber) data.telephone = `+${shop.whatsappNumber}`;
  if (shop.email) data.email = shop.email;
  if (shop.latitude !== null && shop.longitude !== null) {
    data.geo = { "@type": "GeoCoordinates", latitude: shop.latitude, longitude: shop.longitude };
  }
  if (shop.mapUrl) data.hasMap = shop.mapUrl;
  const sameAs = [shop.instagramUrl, shop.facebookUrl, shop.xUrl].filter(Boolean);
  if (sameAs.length) data.sameAs = sameAs;
  return data;
}

/** A Google Maps link for the shop: the saved link, else its position, else its address. */
/** The showroom's location for an embedded Google map (no key needed); the store CSP allows this frame only. */
export function mapEmbed(shop: ShopSettings): string {
  const query =
    shop.latitude !== null && shop.longitude !== null
      ? `${shop.latitude},${shop.longitude}`
      : [shop.shopName, formatAddress(shop)].filter(Boolean).join(", ");
  // The embed address itself: the older "?output=embed" form answers with a redirect that carries
  // X-Frame-Options: SAMEORIGIN, which some browsers refuse inside a frame. "!" in the query would
  // end the field early, so it is dropped.
  return `https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${encodeURIComponent(query.replace(/!/g, " "))}!6i16`;
}

export function mapsLink(shop: ShopSettings): string {
  if (shop.mapUrl) return shop.mapUrl;
  const query =
    shop.latitude !== null && shop.longitude !== null
      ? `${shop.latitude},${shop.longitude}`
      : [shop.shopName, formatAddress(shop)].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
