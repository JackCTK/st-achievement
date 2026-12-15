import sharp from "sharp";

export type ImageSize = { width: number; height: number };

/**
 * Display size of an image as browsers render it: EXIF orientations 5–8
 * rotate by 90°, so width and height swap. Returns null when unreadable.
 */
export async function readImageSize(input: Uint8Array | string): Promise<ImageSize | null> {
  try {
    const meta = await sharp(typeof input === "string" ? input : Buffer.from(input)).metadata();
    if (!meta.width || !meta.height) return null;
    const rotated = (meta.orientation ?? 1) >= 5;
    return rotated
      ? { width: meta.height, height: meta.width }
      : { width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}
