export type ParcelContactRow = {
  id: number;
  userId: number;
  name: string;
  address: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  phone: string;
  isDefaultSender: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export function cleanText(value: string | null | undefined, max = 200): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

/** Thai postal codes are 5 digits; anything else is dropped. */
export function normalizePostalCode(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.slice(0, 5);
}

export function normalizePhone(value: string | null | undefined): string {
  return (value ?? "").replace(/[^\d+\-\s()]/g, "").trim().slice(0, 32);
}

export function toContactDto(row: ParcelContactRow) {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    address: row.address,
    subdistrict: row.subdistrict,
    district: row.district,
    province: row.province,
    postalCode: row.postalCode,
    phone: row.phone,
    isDefaultSender: row.isDefaultSender,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Default sender first, then Thai-aware name order. */
export function compareContacts(
  a: { id: number; name: string; isDefaultSender: boolean },
  b: { id: number; name: string; isDefaultSender: boolean },
): number {
  if (a.isDefaultSender !== b.isDefaultSender) return a.isDefaultSender ? -1 : 1;
  const byName = a.name.localeCompare(b.name, "th", { numeric: true, sensitivity: "base" });
  return byName !== 0 ? byName : a.id - b.id;
}

export type AddressSuggestion = {
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  /** How many saved contacts share this area (higher = more likely). */
  count: number;
};

/** Collapse contacts into distinct areas that match `q` on any area field. */
export function suggestAreas(
  rows: Array<Pick<ParcelContactRow, "subdistrict" | "district" | "province" | "postalCode">>,
  q: string,
  limit = 8,
): AddressSuggestion[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const byKey = new Map<string, AddressSuggestion>();
  for (const row of rows) {
    if (!row.subdistrict && !row.district && !row.province && !row.postalCode) continue;
    const hay = [row.subdistrict, row.district, row.province, row.postalCode]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(needle)) continue;
    const key = [row.subdistrict, row.district, row.province, row.postalCode].join("|");
    const hit = byKey.get(key);
    if (hit) hit.count += 1;
    else
      byKey.set(key, {
        subdistrict: row.subdistrict,
        district: row.district,
        province: row.province,
        postalCode: row.postalCode,
        count: 1,
      });
  }
  return [...byKey.values()]
    .sort((a, b) => b.count - a.count || a.province.localeCompare(b.province, "th"))
    .slice(0, limit);
}
