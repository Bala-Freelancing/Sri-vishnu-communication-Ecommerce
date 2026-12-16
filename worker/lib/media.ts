import type { Context } from "hono";
import { AppError } from "./errors";
import type { AppEnv } from "../types";

type Ctx = Context<AppEnv>;

/** The picture bucket, or a clear "not switched on yet" answer. */
export function requireBucket(c: Ctx): R2Bucket {
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  if (!bucket) throw new AppError(503, "STORAGE_OFF", "Picture storage is not switched on yet. Ask your developer to enable it.");
  return bucket;
}

/** Every new key must be a file that was really uploaded, so nothing ever points at a missing picture. */
export async function assertUploaded(c: Ctx, keys: string[], field: string): Promise<void> {
  if (keys.length === 0) return;
  const bucket = requireBucket(c);
  const found = await Promise.all(keys.map((k) => bucket.head(k)));
  if (found.some((f) => !f)) {
    const message = "Upload the photo again";
    throw new AppError(400, "VALIDATION", message, { fields: { [field]: [message] } });
  }
}

/** Deletes pictures nothing uses any more. Best effort: a leftover file costs only space. */
export async function releaseUnused(c: Ctx, keys: string[]): Promise<void> {
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  const wanted = keys.filter(Boolean);
  if (!bucket || wanted.length === 0) return;
  try {
    const { results } = await c.env.DB.prepare(
      `SELECT value AS key FROM json_each(?1)
        WHERE value NOT IN (SELECT image_key FROM banners UNION SELECT video_key FROM banners
                            UNION SELECT image_key FROM hero_slides UNION SELECT image_tall_key FROM hero_slides
                            UNION SELECT image_key FROM daily_offers)
          AND '/media/' || value NOT IN (SELECT src FROM product_images)`,
    )
      .bind(JSON.stringify(wanted))
      .all<{ key: string }>();
    if (results.length) await bucket.delete(results.map((r) => r.key));
  } catch (err) {
    console.error(JSON.stringify({ level: "warn", message: "could not delete unused pictures", error: String(err) }));
  }
}
