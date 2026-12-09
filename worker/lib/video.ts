export type VideoType = "video/mp4" | "video/webm";

/**
 * What the bytes really are (the Content-Type header is never trusted): an MP4 starts with
 * a size and "ftyp"; a WebM starts with the EBML marker. QuickTime (.mov) is refused because
 * only some browsers play it; the owner exports an MP4 instead.
 */
export function sniffVideo(bytes: Uint8Array): { type: VideoType; ext: string } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(4, 8) === "ftyp" && ascii(8, 12) !== "qt  ") return { type: "video/mp4", ext: "mp4" };
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { type: "video/webm", ext: "webm" };
  return null;
}
