import { describe, expect, it } from "vitest";
import { calculateOrderTotals, formatOrderNumber } from "../src/modules/orders/order-calculator";

describe("calculateOrderTotals", () => {
  it("sums lines, rounds tax, and clamps the delivery fee", () => {
    expect(
      calculateOrderTotals(
        [
          { unitPrice: 6_000, qty: 2 },
          { unitPrice: 9_500, qty: 1 },
        ],
        8_000,
      ),
    ).toEqual({
      subtotal: 21_500,
      tax: 2_150,
      serviceCharge: 0,
      deliveryFee: 8_000,
      total: 31_650,
    });

    expect(calculateOrderTotals([{ unitPrice: 1_000, qty: 1 }], -5_000).deliveryFee).toBe(0);
  });

  it("rounds tax half up for fractional rupiah", () => {
    const totals = calculateOrderTotals([{ unitPrice: 5_555, qty: 1 }]);
    expect(totals.tax).toBe(556);
    expect(totals.total).toBe(6_111);
  });
});

describe("formatOrderNumber", () => {
  it("zero-pads the daily sequence", () => {
    expect(formatOrderNumber("KRW01", new Date("2026-09-24T10:00:00Z"), 7)).toBe(
      "KRW01-20260924-0007",
    );
  });
});
