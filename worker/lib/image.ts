export type ImageType = "image/jpeg" | "image/png" | "image/webp";

const EXTENSION: Record<ImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/**
 * What the bytes really are. The Content-Type header comes from the browser
 * and is never trusted. SVG is deliberately not accepted: it can carry scripts.
 */
export function sniffImage(bytes: Uint8Array): { type: ImageType; ext: string } | null {
  let type: ImageType | null = null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) type = "image/jpeg";
  else if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) type = "image/png";
  else if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) type = "image/webp";
  return type ? { type, ext: EXTENSION[type] } : null;
}

/** 16 random bytes as 32 hex characters: the unguessable, never-reused name of an uploaded picture. */
export function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
