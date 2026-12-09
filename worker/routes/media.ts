import { Hono, type Context } from "hono";
import { IMAGE_KEY, MAX_IMAGE_BYTES, type UploadedImage } from "../../shared/banners";
import { AppError } from "../lib/errors";
import { randomName, sniffImage } from "../lib/image";
import { audit } from "../lib/route";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";

/**
 * The picture bucket, or an answer for "not switched on yet". The binding is left out
 * of the deployed config until R2 is enabled on the Cloudflare account (see Deploy).
 */
export function mediaBucket(c: Context<AppEnv>): R2Bucket {
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  if (!bucket) throw new AppError(503, "STORAGE_OFF", "Picture storage is not switched on yet. Ask your developer to enable it.");
  return bucket;
}

/** POST /api/media: the owner uploads one picture (already resized by the admin app). */
export const mediaApiRoutes = new Hono<AppEnv>();
mediaApiRoutes.use("*", requireAuth);

mediaApiRoutes.post("/", async (c) => {
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_IMAGE_BYTES) throw tooBig();
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength === 0) throw new AppError(400, "EMPTY", "No picture was sent.");
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw tooBig();

  const bucket = mediaBucket(c);
  const kind = sniffImage(bytes);
  if (!kind) throw new AppError(415, "NOT_AN_IMAGE", "Upload a JPEG, PNG or WebP picture.");

  const key = `${randomName()}.${kind.ext}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: kind.type } });
  await c.env.DB.batch([audit(c, "media.uploaded", { key, bytes: bytes.byteLength })]);
  return c.json<UploadedImage>({ key, url: `/media/${key}` }, 201);
});

const tooBig = () => new AppError(413, "PAYLOAD_TOO_LARGE", "The picture is too large. Choose a smaller one.");

/** GET /media/:name: public. Names are random and never reused, so a picture can be cached for good. */
export async function serveMedia(c: Context<AppEnv>) {
  const name = c.req.param("name") ?? "";
  if (!IMAGE_KEY.test(name)) return c.body(null, 404);
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  const object = bucket ? await bucket.get(name) : null;
  if (!object) return c.body(null, 404);
  return c.body(object.body, 200, {
    "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: object.httpEtag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
}
