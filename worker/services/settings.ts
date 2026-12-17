import type { ShopSettings } from "../../shared/settings";

interface SettingsRow {
  shop_name: string;
  tagline: string;
  whatsapp_number: string;
  phone: string;
  email: string;
  address_line: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  opening_hours: string;
  map_url: string;
  latitude: number | null;
  longitude: number | null;
  instagram_url: string;
  facebook_url: string;
  x_url: string;
  showroom_brands: string;
  updated_at: number;
}

export async function getShopSettings(db: D1Database): Promise<ShopSettings> {
  const row = await db.prepare("SELECT * FROM shop_settings WHERE id = 1").first<SettingsRow>();
  // Created by migration 0002; missing only if someone deleted it by hand.
  if (!row) throw new Error("shop_settings row is missing");
  return {
    shopName: row.shop_name,
    tagline: row.tagline,
    whatsappNumber: row.whatsapp_number,
    phone: row.phone,
    email: row.email,
    addressLine: row.address_line,
    city: row.city,
    district: row.district,
    state: row.state,
    pincode: row.pincode,
    openingHours: row.opening_hours,
    mapUrl: row.map_url,
    latitude: row.latitude,
    longitude: row.longitude,
    instagramUrl: row.instagram_url,
    facebookUrl: row.facebook_url,
    xUrl: row.x_url,
    showroomBrands: row.showroom_brands,
    updatedAt: row.updated_at,
  };
}
