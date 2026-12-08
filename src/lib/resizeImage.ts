/** Largest upload, a little under the Worker's 2 MB limit. */
const MAX_BYTES = 1_500_000;
/** Longest side to try, in pixels, from best to smallest. */
const SIZES = [1600, 1200, 900];

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
}

/**
 * Shrinks a picture in the browser before upload, so a 6 MB phone photo becomes a
 * few hundred KB and the shop's pages load fast. PNG and WebP keep their transparency;
 * everything else becomes JPEG on white.
 */
export async function resizeImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This file is not a picture this browser can read. Try a JPEG or PNG.");
  }
  const keepAlpha = file.type === "image/png" || file.type === "image/webp";
  const outType = keepAlpha ? "image/png" : "image/jpeg";
  for (const longest of SIZES) {
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    if (!keepAlpha) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await toBlob(canvas, outType);
    if (blob && blob.size <= MAX_BYTES) {
      bitmap.close();
      return blob;
    }
  }
  bitmap.close();
  throw new Error("This picture is too detailed to upload. Try a smaller or simpler one.");
}
