export function parseAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

export function normalizeUnit(value: string | null | undefined): string {
  const unit = (value ?? "").trim().slice(0, 32);
  return unit || "ชิ้น";
}

export function normalizeSupplyName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 120);
}

export function isSupplyLow(quantity: number, lowThreshold: number): boolean {
  return quantity <= lowThreshold;
}

export function toSupplyDto(row: {
  id: number;
  userId: number;
  name: string;
  quantity: string | number;
  unit: string;
  lowThreshold: string | number;
  notes: string;
  lastNotifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const quantity = Number(row.quantity);
  const lowThreshold = Number(row.lowThreshold);
  const qty = Number.isFinite(quantity) ? quantity : 0;
  const threshold = Number.isFinite(lowThreshold) ? lowThreshold : 0;
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    quantity: qty,
    unit: row.unit,
    lowThreshold: threshold,
    notes: row.notes,
    isLow: isSupplyLow(qty, threshold),
    lastNotifiedAt: row.lastNotifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function compareSupplyNames(
  a: { id?: number; name?: string | null },
  b: { id?: number; name?: string | null },
): number {
  const byName = (a.name ?? "").localeCompare(b.name ?? "", "th", {
    numeric: true,
    sensitivity: "base",
  });
  if (byName !== 0) return byName;
  return (a.id ?? 0) - (b.id ?? 0);
}
