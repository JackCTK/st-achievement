/** Home card illustrations, resized to WebP at three widths (hashed, so cached for a year). */
const files = import.meta.glob<string>("./*.webp", { eager: true, query: "?url", import: "default" });

const WIDTHS = [480, 800, 1200] as const;

export type LandingImage = { src: string; srcset: string };

export function landingImage(name: string): LandingImage {
  const url = (w: number) => files[`./${name}-${w}.webp`];
  return {
    src: url(800),
    srcset: WIDTHS.map((w) => `${url(w)} ${w}w`).join(", "),
  };
}
