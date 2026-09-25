import sharp from "sharp";

/** Enough for a ~80px avatar on a 3x screen. */
const DEFAULT_MAX_EDGE = 256;
const DEFAULT_QUALITY = 70;

/**
 * Decode any sharp-supported image, resize (cover), encode as WebP.
 */
export async function convertImageToWebp(
  input: Uint8Array,
  options?: { maxEdge?: number; quality?: number },
): Promise<Uint8Array> {
  const maxEdge = options?.maxEdge ?? DEFAULT_MAX_EDGE;
  const quality = options?.quality ?? DEFAULT_QUALITY;
  try {
    const buffer = await sharp(Buffer.from(input))
      .rotate()
      .resize(maxEdge, maxEdge, {
        fit: "cover",
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 6, smartSubsample: true })
      .toBuffer();
    return new Uint8Array(buffer);
  } catch {
    throw new Error("INVALID_IMAGE");
  }
}
