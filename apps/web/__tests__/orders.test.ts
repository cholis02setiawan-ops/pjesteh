import { describe, expect, it } from "vitest";
import {
  calculateTotals,
  canCancel,
  nextStatus,
  orderNumberFor,
  type Order,
} from "@/lib/orders";

function orderWithNumber(number: string): Order {
  return {
    id: number,
    number,
    channel: "QR",
    outletCode: "KRW01",
    items: [],
    subtotal: 0,
    tax: 0,
    serviceCharge: 0,
    deliveryFee: 0,
    total: 0,
    status: "PENDING_PAYMENT",
    paymentMethod: "CASH",
    paymentStatus: "UNPAID",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("calculateTotals", () => {
  it("adds 10% PBJT and the delivery fee", () => {
    expect(calculateTotals([{ qty: 2, unitPrice: 10_000 }], 8_000)).toEqual({
      subtotal: 20_000,
      tax: 2_000,
      serviceCharge: 0,
      deliveryFee: 8_000,
      total: 30_000,
    });
  });

  it("clamps a negative delivery fee", () => {
    expect(calculateTotals([{ qty: 1, unitPrice: 5_000 }], -10_000).deliveryFee).toBe(0);
  });
});

describe("orderNumberFor", () => {
  it("starts at 0001", () => {
    expect(orderNumberFor("KRW01", [], new Date("2026-09-24T03:00:00Z"))).toBe(
      "KRW01-20260924-0001",
    );
  });

  it("uses the highest existing sequence instead of the count", () => {
    const existing = [
      orderWithNumber("KRW01-20260924-0002"),
      orderWithNumber("KRW01-20260924-0007"),
      orderWithNumber("KRW01-20260923-0099"),
    ];
    expect(orderNumberFor("KRW01", existing, new Date("2026-09-24T03:00:00Z"))).toBe(
      "KRW01-20260924-0008",
    );
  });
});

describe("order lifecycle helpers", () => {
  it("advances through the kitchen flow", () => {
    expect(nextStatus("PENDING_PAYMENT")).toBe("CONFIRMED");
    expect(nextStatus("CONFIRMED")).toBe("PREPARING");
    expect(nextStatus("PREPARING")).toBe("READY");
    expect(nextStatus("READY")).toBe("COMPLETED");
    expect(nextStatus("COMPLETED")).toBeNull();
  });

  it("only cancels before preparation", () => {
    expect(canCancel("PENDING_PAYMENT")).toBe(true);
    expect(canCancel("CONFIRMED")).toBe(true);
    expect(canCancel("PREPARING")).toBe(false);
    expect(canCancel("READY")).toBe(false);
  });
});
