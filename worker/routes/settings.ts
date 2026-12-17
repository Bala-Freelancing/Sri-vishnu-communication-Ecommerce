import { Hono } from "hono";
import { shopSettingsInputSchema, type ShopSettings } from "../../shared/settings";
import { conflict, diff } from "../lib/db";
import { auditIfChanged, nextStamp } from "../lib/route";
import { requireAuth, validate } from "../middleware";
import { getShopSettings } from "../services/settings";
import type { AppEnv } from "../types";

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use("*", requireAuth);

settingsRoutes.get("/shop", async (c) => c.json<ShopSettings>(await getShopSettings(c.env.DB)));

settingsRoutes.put("/shop", validate("json", shopSettingsInputSchema), async (c) => {
  const input = c.req.valid("json");
  const db = c.env.DB;
  const before = await getShopSettings(db);
  if (before.updatedAt !== input.updatedAt) throw conflict();

  const { updatedAt: _ignored, ...sent } = input;
  const fields = { ...sent, xUrl: sent.xUrl ?? before.xUrl };
  const stamp = nextStamp(before.updatedAt);
  const { updatedAt: _b, ...beforeFields } = before;

  // The WHERE on updated_at makes the save conditional, and auditIfChanged
  // only writes when the update did, so a lost race leaves no trace.
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE shop_settings SET
           shop_name = ?1, tagline = ?2, whatsapp_number = ?3, phone = ?4, email = ?5,
           address_line = ?6, city = ?7, district = ?8, state = ?9, pincode = ?10,
           opening_hours = ?11, map_url = ?12, latitude = ?13, longitude = ?14,
           instagram_url = ?15, facebook_url = ?16, showroom_brands = ?17, updated_at = ?18, x_url = ?20
         WHERE id = 1 AND updated_at = ?19`,
      )
      .bind(
        fields.shopName, fields.tagline, fields.whatsappNumber, fields.phone, fields.email,
        fields.addressLine, fields.city, fields.district, fields.state, fields.pincode,
        fields.openingHours, fields.mapUrl, fields.latitude, fields.longitude,
        fields.instagramUrl, fields.facebookUrl, fields.showroomBrands, stamp, input.updatedAt, fields.xUrl,
      ),
    auditIfChanged(c, "settings.updated", { changes: diff(beforeFields, fields) }),
  ]);
  if (!update?.meta.changes) throw conflict();

  return c.json<ShopSettings>({ ...fields, updatedAt: stamp });
});
