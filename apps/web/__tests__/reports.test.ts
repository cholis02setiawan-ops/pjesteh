import { describe, expect, it } from "vitest";
import type { Order } from "@/lib/orders";
import type { Reservation } from "@/lib/reservations";
import type { Shift } from "@/lib/shift";
import {
  accountTotals,
  assertBalanced,
  buildDepositJournal,
  buildSalesJournal,
  buildShiftJournal,
  summarizeSales,
} from "@/lib/reports";

const cashOrder: Order = {
  id: "ord_1",
  number: "KRW01-20260924-0001",
  channel: "POS",
  outletCode: "KRW01",
  items: [
    {
      productId: "p1",
      name: "Es Teh",
      variantId: "v1",
      variantName: "Reguler",
      qty: 2,
      unitPrice: 10_000,
      modifiers: [],
    },
  ],
  subtotal: 20_000,
  tax: 2_000,
  serviceCharge: 0,
  deliveryFee: 0,
  total: 22_000,
  status: "COMPLETED",
  paymentMethod: "CASH",
  paymentStatus: "PAID",
  createdAt: "2026-09-24T03:00:00.000Z",
  updatedAt: "2026-09-24T03:00:00.000Z",
};

const deliveryOrder: Order = {
  ...cashOrder,
  id: "ord_2",
  number: "KRW01-20260924-0002",
  channel: "DELIVERY",
  subtotal: 30_000,
  tax: 3_000,
  deliveryFee: 8_000,
  total: 41_000,
  paymentMethod: "TRANSFER",
  items: [{ ...cashOrder.items[0], qty: 3, name: "Es Teh Lemon" }],
};

describe("summarizeSales", () => {
  it("ignores unpaid and cancelled orders", () => {
    const summary = summarizeSales([
      cashOrder,
      deliveryOrder,
      { ...cashOrder, id: "unpaid", paymentStatus: "UNPAID" },
      { ...cashOrder, id: "cancelled", status: "CANCELLED" },
    ]);

    expect(summary.orderCount).toBe(2);
    expect(summary.itemCount).toBe(5);
    expect(summary.grossRevenue).toBe(50_000);
    expect(summary.tax).toBe(5_000);
    expect(summary.deliveryFees).toBe(8_000);
    expect(summary.averageTicket).toBe(31_500);
    expect(summary.cashTotal).toBe(22_000);
    expect(summary.nonCashTotal).toBe(41_000);
    expect(summary.byChannel.POS).toEqual({ count: 1, revenue: 20_000 });
    expect(summary.byChannel.DELIVERY).toEqual({ count: 1, revenue: 30_000 });
    expect(summary.byProduct[0]).toEqual({ name: "Es Teh Lemon", qty: 3, revenue: 30_000 });
  });

  it("returns an empty summary for no orders", () => {
    const summary = summarizeSales([]);
    expect(summary.orderCount).toBe(0);
    expect(summary.averageTicket).toBe(0);
    expect(summary.byDay).toEqual([]);
  });
});

describe("journals", () => {
  it("builds balanced sales entries", () => {
    const entries = buildSalesJournal([cashOrder, deliveryOrder]);
    expect(entries).toHaveLength(2);
    for (const entry of entries) expect(assertBalanced(entry)).toBe(true);
    expect(entries[1].lines.some((line) => line.account.toLowerCase().includes("pengiriman"))).toBe(
      true,
    );
  });

  it("posts deposits to a liability", () => {
    const reservation = {
      id: "rsv_1",
      code: "RSV-1",
      outletCode: "KRW01",
      name: "Arif",
      phone: "0812",
      area: "Lesehan",
      date: "2026-09-25",
      time: "19:00",
      partySize: 8,
      status: "CONFIRMED",
      policyName: "Lesehan",
      depositRequired: 200_000,
      depositPaid: 200_000,
      createdAt: "2026-09-24T03:00:00.000Z",
      updatedAt: "2026-09-24T03:00:00.000Z",
    } satisfies Reservation;

    const [entry] = buildDepositJournal([reservation]);
    expect(entry.lines).toEqual([
      { account: "1-1200 Bank", debit: 200_000, credit: 0 },
      { account: "2-1200 Pendapatan diterima di muka — DP", debit: 0, credit: 200_000 },
    ]);
    expect(assertBalanced(entry)).toBe(true);
  });

  it("records a cash variance and ignores zero variance", () => {
    const base: Shift = {
      id: "shift_1",
      number: "SHIFT-20260924-01",
      outletCode: "KRW01",
      staffName: "Sari",
      openingFloat: 500_000,
      status: "CLOSED",
      openedAt: "2026-09-24T01:00:00.000Z",
      closedAt: "2026-09-24T10:00:00.000Z",
      countedCash: 495_000,
      expectedCash: 500_000,
      variance: -5_000,
      movements: [],
    };

    const [entry] = buildShiftJournal(base);
    expect(entry.lines[0]).toEqual({ account: "6-1900 Selisih kas", debit: 5_000, credit: 0 });
    expect(assertBalanced(entry)).toBe(true);
    expect(buildShiftJournal({ ...base, variance: 0 })).toEqual([]);
    expect(buildShiftJournal({ ...base, status: "OPEN" })).toEqual([]);
  });

  it("aggregates account totals", () => {
    const entries = buildSalesJournal([cashOrder]);
    expect(accountTotals(entries)).toEqual([
      { account: "1-1100 Kas di laci kasir", debit: 22_000, credit: 0 },
      { account: "4-1100 Penjualan minuman", debit: 0, credit: 20_000 },
      { account: "2-1300 Utang pajak PBJT", debit: 0, credit: 2_000 },
    ]);
  });
});
