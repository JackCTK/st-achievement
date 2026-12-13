/**
 * Counts how often each color is used across runners, for sorting the color pickers.
 *
 * A runner stores its colors as text such as "white / red / pearl #E8E0D0": preset ids (or
 * their aliases) and custom tokens ("name #RRGGBB") separated by / | or ,. This mirrors the
 * parsing the clients do (apps/web/src/lib/gunpla-colors.ts), so the preset ids and aliases
 * below must stay in step with that file.
 */
const PRESET_ALIASES: Record<string, string[]> = {
  white: ["ขาว"],
  gray: ["grey", "เทา"],
  darkGray: ["dark grey", "dark-gray", "เทาเข้ม", "black", "ดำ"],
  red: ["แดง"],
  blue: ["น้ำเงิน", "ฟ้า"],
  yellow: ["เหลือง"],
  green: ["เขียว"],
  orange: ["ส้ม"],
  purple: ["ม่วง"],
  pink: ["ชมพู"],
  brown: ["น้ำตาล"],
  clear: ["ใส", "translucent", "transparent"],
  gold: ["ทอง", "chrome", "metallic"],
  silver: ["เงิน"],
};

export const GUNPLA_PRESET_IDS = Object.keys(PRESET_ALIASES);

const PRESET_BY_KEY = new Map<string, string>();
for (const [id, aliases] of Object.entries(PRESET_ALIASES)) {
  PRESET_BY_KEY.set(id.toLowerCase(), id);
  for (const alias of aliases) PRESET_BY_KEY.set(alias.toLowerCase(), id);
}

function normalizeToken(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export type ColorUsage = {
  /** Runners using each preset id. */
  presets: Map<string, number>;
  /** Runners using each custom token, keyed by the lower-cased text ("pearl #e8e0d0"). */
  customs: Map<string, number>;
};

/** Each runner counts a color once, however many times it is written in its text. */
export function countColorUsage(runnerColors: string[]): ColorUsage {
  const presets = new Map<string, number>();
  const customs = new Map<string, number>();
  for (const value of runnerColors) {
    const seen = new Set<string>();
    for (const raw of value.split(/[/|,]+/)) {
      const token = normalizeToken(raw);
      if (!token) continue;
      const key = token.toLowerCase();
      const presetId = PRESET_BY_KEY.get(key);
      const bucket = presetId ? presets : customs;
      const id = presetId ?? key;
      const unique = `${presetId ? "p" : "c"}:${id}`;
      if (seen.has(unique)) continue;
      seen.add(unique);
      bucket.set(id, (bucket.get(id) ?? 0) + 1);
    }
  }
  return { presets, customs };
}

/**
 * How many runners use a saved color. The picker stores it as "name #HEX"; a color saved
 * without a name (name equal to its hex) may also appear as just "#HEX".
 */
export function savedColorUseCount(
  usage: ColorUsage,
  color: { name: string; hex: string },
): number {
  const hex = color.hex.toUpperCase();
  const full = `${color.name} ${hex}`.toLowerCase();
  let count = usage.customs.get(full) ?? 0;
  if (color.name.toUpperCase() === hex) count += usage.customs.get(hex.toLowerCase()) ?? 0;
  return count;
}

export function presetUsageList(usage: ColorUsage): { id: string; count: number }[] {
  return GUNPLA_PRESET_IDS.map((id) => ({ id, count: usage.presets.get(id) ?? 0 }));
}
