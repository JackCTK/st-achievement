import { describe, expect, test } from "bun:test";
import { allocateLargestRemainder, calculateDiscount, summaryText, type DiscountInput } from "./discount";

const receipt: DiscountInput = {
  items: [
    { id: "cocoa", name: "Cocoa", price: 52, qty: 1, personIds: [] },
    { id: "honey", name: "Black Honey", price: 60, qty: 1, personIds: [] },
  ],
  deliveryFee: 9,
  deliveryDiscount: 5,
  discounts: [{ id: "d1", kind: "percent", percent: 30, cap: 100 }],
  shipSplit: "proportional",
  round: "baht",
  appTotal: 82,
  people: [],
};

describe("allocateLargestRemainder", () => {
  test("keeps the rounded parts equal to the rounded total", () => {
    expect(allocateLargestRemainder(4, [52, 60], 0.01)).toEqual([1.86, 2.14]);
    expect(allocateLargestRemainder(33.6, [52, 60], 1)).toEqual([16, 18]);
  });
});

describe("calculateDiscount", () => {
  test("matches the receipt example in whole baht", () => {
    const result = calculateDiscount(receipt);
    expect(result.items.map((item) => item.pay)).toEqual([38, 44]);
    expect(result.grandTotal).toBe(82);
    expect(result.matchesApp).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  test("keeps satang and still sums exactly", () => {
    const result = calculateDiscount({ ...receipt, round: "satang", appTotal: 82.4 });
    expect(result.items.map((item) => item.pay)).toEqual([38.26, 44.14]);
    expect(result.grandTotal).toBe(82.4);
    expect(result.items.reduce((sum, item) => sum + item.discount, 0)).toBe(33.6);
    expect(result.items.reduce((sum, item) => sum + item.shipping, 0)).toBe(4);
  });

  test("splits one menu across people and a fixed discount", () => {
    const result = calculateDiscount({
      items: [
        { id: "shared", name: "Shared set", price: 100, qty: 2, personIds: ["a", "b"] },
      ],
      deliveryFee: 10,
      deliveryDiscount: 0,
      discounts: [{ id: "fix", kind: "fixed", amount: 30 }],
      shipSplit: "equal",
      round: "baht",
      appTotal: null,
      people: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
    });
    expect(result.foodTotal).toBe(200);
    expect(result.grandTotal).toBe(180);
    expect(result.people.map((person) => person.pay).reduce((sum, pay) => sum + pay, 0)).toBe(180);
  });

  test("warns when discounts exceed the bill", () => {
    const result = calculateDiscount({
      ...receipt,
      discounts: [{ id: "big", kind: "fixed", amount: 500 }],
      appTotal: null,
    });
    expect(result.foodDiscount).toBe(112);
    expect(result.warnings).toContain("discountCapped");
  });
});

describe("summaryText", () => {
  test("uses the given labels and lists people last", () => {
    const input: DiscountInput = {
      ...receipt,
      people: [{ id: "a", name: "A" }],
      items: receipt.items.map((item) => ({ ...item, personIds: ["a"] })),
    };
    const labels = { title: "หารบิล", total: "ยอดรวม", perPerson: "แต่ละคนจ่าย", currency: "บาท" };
    expect(summaryText(calculateDiscount(input), "baht", labels)).toBe(
      "หารบิล\nCocoa: 38 บาท\nBlack Honey: 44 บาท\nยอดรวม: 82 บาท\n\nแต่ละคนจ่าย\nA: 82 บาท",
    );
  });
});
