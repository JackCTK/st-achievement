export type RoundMode = "satang" | "baht";
export type ShipSplit = "proportional" | "equal";

export type MenuLine = {
  id: string;
  name: string;
  price: number;
  qty: number;
  personIds: string[];
};

export type FoodDiscount =
  | { id: string; kind: "percent"; percent: number; cap: number | null }
  | { id: string; kind: "fixed"; amount: number };

export type Person = { id: string; name: string };

export type DiscountInput = {
  items: MenuLine[];
  deliveryFee: number;
  deliveryDiscount: number;
  discounts: FoodDiscount[];
  shipSplit: ShipSplit;
  round: RoundMode;
  appTotal: number | null;
  people: Person[];
};

export type MenuResult = {
  id: string;
  name: string;
  line: number;
  discount: number;
  shipping: number;
  pay: number;
  personIds: string[];
};

export type PersonResult = {
  id: string;
  name: string;
  pay: number;
};

export type DiscountResult = {
  items: MenuResult[];
  people: PersonResult[];
  unassigned: number;
  foodTotal: number;
  foodDiscount: number;
  discountRequested: number;
  netDelivery: number;
  grandTotal: number;
  warnings: string[];
  appTotal: number | null;
  matchesApp: boolean | null;
};

function unitOf(mode: RoundMode): number {
  return mode === "baht" ? 1 : 0.01;
}

function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

/** Split `total` by weights so the rounded parts sum exactly to the rounded total. */
export function allocateLargestRemainder(
  total: number,
  weights: number[],
  unit: number,
): number[] {
  if (weights.length === 0) return [];
  const safeUnit = unit > 0 ? unit : 0.01;
  const targetUnits = Math.round(Math.max(0, total) / safeUnit);
  const safeWeights = weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 0));
  const weightSum = safeWeights.reduce((sum, weight) => sum + weight, 0);
  if (targetUnits === 0 || weightSum === 0) return weights.map(() => 0);

  const exact = safeWeights.map((weight) => (weight / weightSum) * targetUnits);
  const floors = exact.map((value) => Math.floor(value));
  let remaining = targetUnits - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  let cursor = 0;
  while (remaining > 0 && order.length > 0) {
    floors[order[cursor % order.length]!.index] += 1;
    remaining -= 1;
    cursor += 1;
  }
  return floors.map((count) => Number((count * safeUnit).toFixed(2)));
}

function discountRequestedAmount(discount: FoodDiscount, foodTotal: number): number {
  if (discount.kind === "fixed") return nonNegative(discount.amount);
  const raw = foodTotal * (nonNegative(discount.percent) / 100);
  if (discount.cap === null || !Number.isFinite(discount.cap)) return raw;
  return Math.min(raw, nonNegative(discount.cap));
}

export function calculateDiscount(input: DiscountInput): DiscountResult {
  const warnings: string[] = [];
  const roundUnit = unitOf(input.round);

  const items = input.items.map((item) => ({
    id: item.id,
    name: item.name.trim() || "ไม่มีชื่อ",
    line: nonNegative(item.price) * Math.max(0, Math.floor(nonNegative(item.qty) || 0)),
    personIds: item.personIds,
  }));

  if (input.items.some((item) => item.price < 0 || item.qty < 0)) {
    warnings.push("ราคาหรือจำนวนติดลบ ระบบใช้ 0 แทน");
  }
  if (input.deliveryFee < 0 || input.deliveryDiscount < 0) {
    warnings.push("ค่าส่งหรือส่วนลดค่าส่งติดลบ ระบบใช้ 0 แทน");
  }

  const foodTotal = items.reduce((sum, item) => sum + item.line, 0);
  const requestedParts = input.discounts.map((discount) =>
    discountRequestedAmount(discount, foodTotal),
  );
  const discountRequested = requestedParts.reduce((sum, amount) => sum + amount, 0);
  const foodDiscount = Math.min(foodTotal, discountRequested);
  if (discountRequested > foodTotal + 0.000001 && foodTotal > 0) {
    warnings.push("ส่วนลดอาหารรวมกันเกินยอดอาหาร จึงตัดที่ยอดอาหาร");
  }
  if (input.discounts.some((discount) => discount.kind === "percent" && discount.percent < 0)) {
    warnings.push("เปอร์เซ็นต์ส่วนลดติดลบ ระบบใช้ 0 แทน");
  }
  if (input.discounts.some((discount) => discount.kind === "percent" && discount.percent > 100)) {
    warnings.push("ส่วนลดมากกว่า 100%");
  }

  const deliveryFee = nonNegative(input.deliveryFee);
  const deliveryDiscount = nonNegative(input.deliveryDiscount);
  const netDelivery = Math.max(0, deliveryFee - deliveryDiscount);
  if (deliveryDiscount > deliveryFee) {
    warnings.push("ส่วนลดค่าส่งมากกว่ค่าส่ง ค่าส่งสุทธิจึงเป็น 0");
  }

  const lineWeights = items.map((item) => item.line);
  const shipWeights =
    input.shipSplit === "equal" ? items.map(() => 1) : lineWeights;
  const discounts = allocateLargestRemainder(foodDiscount, lineWeights, roundUnit);
  const shipping = allocateLargestRemainder(netDelivery, shipWeights, roundUnit);

  const menuResults: MenuResult[] = items.map((item, index) => ({
    id: item.id,
    name: item.name,
    line: item.line,
    discount: discounts[index] ?? 0,
    shipping: shipping[index] ?? 0,
    pay: item.line - (discounts[index] ?? 0) + (shipping[index] ?? 0),
    personIds: item.personIds,
  }));

  const grandTotal = menuResults.reduce((sum, item) => sum + item.pay, 0);

  const peoplePay = new Map(input.people.map((person) => [person.id, 0]));
  for (const item of menuResults) {
    const eaters = input.people.filter((person) => item.personIds.includes(person.id));
    if (!eaters.length) continue;
    const shares = allocateLargestRemainder(
      item.pay,
      eaters.map(() => 1),
      roundUnit,
    );
    eaters.forEach((person, index) => {
      peoplePay.set(person.id, (peoplePay.get(person.id) ?? 0) + (shares[index] ?? 0));
    });
  }
  const peopleResults: PersonResult[] = input.people.map((person) => ({
    id: person.id,
    name: person.name.trim() || "ไม่มีชื่อ",
    pay: Number((peoplePay.get(person.id) ?? 0).toFixed(2)),
  }));

  if (input.people.length > 0 && menuResults.some((item) => item.line > 0 && item.personIds.length === 0)) {
    warnings.push("มีเมนูที่ยังไม่ได้ระบุว่าใครกิน");
  }

  const unassigned = menuResults
    .filter((item) => item.personIds.length === 0)
    .reduce((sum, item) => sum + item.pay, 0);

  const appTotal = input.appTotal !== null && Number.isFinite(input.appTotal) ? input.appTotal : null;
  const matchesApp = appTotal === null ? null : Math.abs(appTotal - grandTotal) < roundUnit / 2;
  if (matchesApp === false) {
    warnings.push("ยอดที่คำนวณได้ไม่ตรงกับยอดในแอป");
  }

  return {
    items: menuResults,
    people: peopleResults,
    unassigned,
    foodTotal,
    foodDiscount: menuResults.reduce((sum, item) => sum + item.discount, 0),
    discountRequested,
    netDelivery: menuResults.reduce((sum, item) => sum + item.shipping, 0),
    grandTotal,
    warnings,
    appTotal,
    matchesApp,
  };
}

export function formatBaht(value: number, round: RoundMode): string {
  const amount = round === "baht" ? Math.round(value) : value;
  return amount.toLocaleString("th-TH", {
    minimumFractionDigits: round === "baht" ? 0 : 2,
    maximumFractionDigits: round === "baht" ? 0 : 2,
  });
}

export function summaryText(input: DiscountInput, result: DiscountResult): string {
  const lines = [
    "หารส่วนลด",
    ...result.items.map(
      (item) => `${item.name}: ${formatBaht(item.pay, input.round)} บาท`,
    ),
    `รวม ${formatBaht(result.grandTotal, input.round)} บาท`,
  ];
  if (result.matchesApp === true) lines.push("ตรงกับยอดในแอป");
  if (result.matchesApp === false && result.appTotal !== null) {
    lines.push(`ยอดในแอป ${formatBaht(result.appTotal, input.round)} บาท`);
  }
  if (result.people.length) {
    lines.push("", "แต่ละคน");
    for (const person of result.people) {
      lines.push(`${person.name}: ${formatBaht(person.pay, input.round)} บาท`);
    }
  }
  return lines.join("\n");
}
