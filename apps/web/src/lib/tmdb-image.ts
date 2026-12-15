/**
 * TMDB serves each poster at fixed widths (w92 … w780, original). The API stores the
 * w500 URL; this picks smaller ones for small slots so lists don't download full posters.
 * Other URLs (AniList, custom) pass through unchanged, with no srcset.
 */
const TMDB_POSTER = /^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w\d+|original)(\/.+)$/;

export type PosterSize = 92 | 154 | 185 | 342 | 500 | 780;

export function posterSrcset(url: string, widths: PosterSize[]): { src: string; srcset?: string } {
  const m = TMDB_POSTER.exec(url);
  if (!m || widths.length === 0) return { src: url };
  const at = (w: number) => `${m[1]}w${w}${m[2]}`;
  return {
    src: at(widths[0]!),
    srcset: widths.map((w) => `${at(w)} ${w}w`).join(", "),
  };
}
