import { describe, expect, it } from "vitest";
import type { Order } from "@/lib/orders";
import { cashSalesFor, expectedCash, type Shift } from "@/lib/shift";

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: "order_1",
    number: "KRW01-001",
    channel: "POS",
    outletCode: "KRW01",
    items: [],
    subtotal: 10_000,
    tax: 1_000,
    serviceCharge: 0,
    deliveryFee: 0,
    total: 11_000,
    status: "COMPLETED",
    paymentMethod: "CASH",
    paymentStatus: "PAID",
    shiftId: "shift_1",
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-02T10:05:00.000Z",
    ...overrides,
  };
}

const shift: Shift = {
  id: "shift_1",
  number: "SHIFT-20261202-01",
  outletCode: "KRW01",
  staffName: "Kasir",
  openingFloat: 100_000,
  status: "OPEN",
  openedAt: "2026-12-02T08:00:00.000Z",
  movements: [],
};

describe("shift cash reconciliation", () => {
  it("counts only paid cash orders from the same shift", () => {
    const orders = [
      makeOrder({ id: "a", total: 11_000 }),
      makeOrder({ id: "b", total: 20_000 }),
      makeOrder({ id: "c", total: 30_000, paymentMethod: "QRIS" }),
      makeOrder({ id: "d", total: 40_000, paymentStatus: "UNPAID" }),
      makeOrder({ id: "e", total: 50_000, status: "CANCELLED" }),
      makeOrder({ id: "f", total: 60_000, shiftId: "shift_2" }),
    ];

    expect(cashSalesFor("shift_1", orders)).toBe(31_000);
  });

  it("adds opening float, cash sales, and signed cash movements", () => {
    const orders = [makeOrder({ total: 11_000 })];
    const withMovements: Shift = {
      ...shift,
      movements: [
        { id: "m1", type: "IN", amount: 25_000, note: "Modal tambahan", at: "2026-12-02T09:00:00.000Z" },
        { id: "m2", type: "OUT", amount: 5_000, note: "Beli es", at: "2026-12-02T09:30:00.000Z" },
      ],
    };

    expect(expectedCash(withMovements, orders)).toBe(131_000);
  });
});
