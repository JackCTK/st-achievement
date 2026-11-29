/** Canonical runner color chips; stored as "white / red" (slash-separated labels). */

export type GunplaColorPreset = {
  id: string;
  /** CSS fill for the swatch */
  hex: string;
  /** Light fills need a border to stay visible */
  bordered?: boolean;
  /** Alternate spellings that map to this preset when parsing free text */
  aliases?: string[];
};

export const GUNPLA_COLOR_PRESETS: readonly GunplaColorPreset[] = [
  { id: "white", hex: "#F4F4F5", bordered: true, aliases: ["ขาว"] },
  { id: "gray", hex: "#A1A1AA", aliases: ["grey", "เทา"] },
  { id: "darkGray", hex: "#3F3F46", aliases: ["dark grey", "dark-gray", "เทาเข้ม", "black", "ดำ"] },
  { id: "red", hex: "#DC2626", aliases: ["แดง"] },
  { id: "blue", hex: "#2563EB", aliases: ["น้ำเงิน", "ฟ้า"] },
  { id: "yellow", hex: "#EAB308", aliases: ["เหลือง"] },
  { id: "green", hex: "#16A34A", aliases: ["เขียว"] },
  { id: "orange", hex: "#EA580C", aliases: ["ส้ม"] },
  { id: "purple", hex: "#7C3AED", aliases: ["ม่วง"] },
  { id: "pink", hex: "#DB2777", aliases: ["ชมพู"] },
  { id: "brown", hex: "#92400E", aliases: ["น้ำตาล"] },
  { id: "clear", hex: "#E0F2FE", bordered: true, aliases: ["ใส", "translucent", "transparent"] },
  { id: "gold", hex: "#D4A017", aliases: ["ทอง", "chrome", "metallic"] },
  { id: "silver", hex: "#C0C0C0", bordered: true, aliases: ["เงิน"] },
] as const;

const PRESET_BY_KEY = new Map<string, GunplaColorPreset>();
for (const preset of GUNPLA_COLOR_PRESETS) {
  PRESET_BY_KEY.set(preset.id.toLowerCase(), preset);
  for (const alias of preset.aliases ?? []) {
    PRESET_BY_KEY.set(alias.toLowerCase(), preset);
  }
}

export type ParsedRunnerColors = {
  presetIds: string[];
  custom: string[];
};

function normalizeToken(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

const CUSTOM_WITH_HEX = /^(.*?)\s*#([0-9a-fA-F]{6})$/;

export type CustomColor = {
  /** Display name; falls back to the hex when left empty */
  name: string;
  /** "#RRGGBB" uppercase, or null for legacy free text without a color */
  hex: string | null;
};

/** Reads a custom token such as "pearl #E8E0D0" (or a legacy plain "pearl"). */
export function splitCustomColor(token: string): CustomColor {
  const trimmed = normalizeToken(token);
  const match = CUSTOM_WITH_HEX.exec(trimmed);
  if (!match) return { name: trimmed, hex: null };
  const hex = `#${match[2]!.toUpperCase()}`;
  return { name: (match[1] ?? "").trim() || hex, hex };
}

/** Builds the stored token for a custom color: "name #RRGGBB" or just the name. */
export function formatCustomColor(name: string, hex: string | null): string {
  const cleanName = normalizeToken(name);
  if (!hex) return cleanName;
  const cleanHex = hex.toUpperCase();
  return cleanName ? `${cleanName} ${cleanHex}` : cleanHex;
}

export function parseRunnerColors(value: string | null | undefined): ParsedRunnerColors {
  const tokens = (value ?? "")
    .split(/[/|,]+/)
    .map(normalizeToken)
    .filter(Boolean);

  const presetIds: string[] = [];
  const custom: string[] = [];
  const seenPreset = new Set<string>();
  const seenCustom = new Set<string>();

  for (const token of tokens) {
    const preset = PRESET_BY_KEY.get(token.toLowerCase());
    if (preset) {
      if (seenPreset.has(preset.id)) continue;
      seenPreset.add(preset.id);
      presetIds.push(preset.id);
      continue;
    }
    const key = token.toLowerCase();
    if (seenCustom.has(key)) continue;
    seenCustom.add(key);
    custom.push(token);
  }

  return { presetIds, custom };
}

/** Persist as slash-separated canonical ids + custom labels. */
export function formatRunnerColors(presetIds: string[], custom: string[]): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const id of presetIds) {
    const preset = GUNPLA_COLOR_PRESETS.find((item) => item.id === id);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    parts.push(preset.id);
  }
  for (const raw of custom) {
    const token = normalizeToken(raw);
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    // If custom matches a preset, store canonical id instead.
    const preset = PRESET_BY_KEY.get(key);
    if (preset) {
      if (seen.has(preset.id)) continue;
      seen.add(preset.id);
      parts.push(preset.id);
      continue;
    }
    seen.add(key);
    parts.push(token);
  }
  return parts.join(" / ").slice(0, 200);
}

export function runnerColorSwatches(value: string | null | undefined): {
  key: string;
  hex: string;
  bordered: boolean;
  labelKey?: string;
  label?: string;
}[] {
  const parsed = parseRunnerColors(value);
  const out: {
    key: string;
    hex: string;
    bordered: boolean;
    labelKey?: string;
    label?: string;
  }[] = [];
  for (const id of parsed.presetIds) {
    const preset = GUNPLA_COLOR_PRESETS.find((item) => item.id === id);
    if (!preset) continue;
    out.push({
      key: preset.id,
      hex: preset.hex,
      bordered: Boolean(preset.bordered),
      labelKey: `gunpla.color.${preset.id}`,
    });
  }
  for (const custom of parsed.custom) {
    const { name, hex } = splitCustomColor(custom);
    out.push({
      key: `custom:${custom}`,
      hex: hex ?? "#A8A29E",
      bordered: true,
      label: name,
    });
  }
  return out;
}
