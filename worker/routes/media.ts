import { Hono, type Context } from "hono";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, MEDIA_KEY, type UploadedImage } from "../../shared/banners";
import { AppError } from "../lib/errors";
import { randomName, sniffImage } from "../lib/image";
import { sniffVideo } from "../lib/video";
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

/** POST /api/media/video: the owner uploads one launch video as it is (the browser cannot shrink video). */
mediaApiRoutes.post("/video", async (c) => {
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_VIDEO_BYTES) throw videoTooBig();
  const bucket = mediaBucket(c);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength === 0) throw new AppError(400, "EMPTY", "No video was sent.");
  if (bytes.byteLength > MAX_VIDEO_BYTES) throw videoTooBig();
  const kind = sniffVideo(bytes);
  if (!kind) throw new AppError(415, "NOT_A_VIDEO", "Upload an MP4 or WebM video. QuickTime (.mov) files must be exported as MP4 first.");

  const key = `${randomName()}.${kind.ext}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: kind.type } });
  await c.env.DB.batch([audit(c, "media.uploaded", { key, bytes: bytes.byteLength })]);
  return c.json<UploadedImage>({ key, url: `/media/${key}` }, 201);
});

const videoTooBig = () => new AppError(413, "PAYLOAD_TOO_LARGE", `The video is too large. Keep it under ${MAX_VIDEO_BYTES / 1024 / 1024} MB, about 30 seconds.`);
const tooBig = () => new AppError(413, "PAYLOAD_TOO_LARGE", "The picture is too large. Choose a smaller one.");

/** GET /media/:name: public. Names are random and never reused, so a file can be cached for good. Honours Range, which video playback and seeking need. */
export async function serveMedia(c: Context<AppEnv>) {
  const name = c.req.param("name") ?? "";
  if (!MEDIA_KEY.test(name)) return c.body(null, 404);
  const bucket = c.env.MEDIA as R2Bucket | undefined;
  if (!bucket) return c.body(null, 404);
  const wantsRange = c.req.header("range") !== undefined;
  let object: R2ObjectBody | R2Object | null;
  try {
    object = await bucket.get(name, wantsRange ? { range: c.req.raw.headers } : undefined);
  } catch {
    // A range the file cannot satisfy.
    const head = await bucket.head(name);
    return c.body(null, 416, { "Content-Range": `bytes */${head?.size ?? 0}` });
  }
  if (!object || !("body" in object)) return c.body(null, 404);

  const headers: Record<string, string> = {
    "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
    ETag: object.httpEtag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  // R2 answers a range that starts past the end with the whole file; the right answer is 416.
  const first = /^bytes=(\d+)-/.exec(c.req.header("range") ?? "");
  if (first && Number(first[1]) >= object.size) return c.body(null, 416, { "Content-Range": `bytes */${object.size}` });
  const r = object.range;
  if (wantsRange && r) {
    const offset = "offset" in r && r.offset !== undefined ? r.offset : object.size - ("suffix" in r && r.suffix !== undefined ? r.suffix : 0);
    const length = "length" in r && r.length !== undefined ? r.length : object.size - offset;
    headers["Content-Range"] = `bytes ${offset}-${offset + length - 1}/${object.size}`;
    headers["Content-Length"] = String(length);
    return c.body(object.body, 206, headers);
  }
  headers["Content-Length"] = String(object.size);
  return c.body(object.body, 200, headers);
}
