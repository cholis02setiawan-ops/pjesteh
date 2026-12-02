"use client";

import type { Order, OrderChannel } from "./orders";
import type { Reservation } from "./reservations";
import type { Shift } from "./shift";

export type LedgerLine = { account: string; debit: number; credit: number };
export type LedgerEntry = {
  id: string;
  date: string;
  ref: string;
  description: string;
  status: "POSTED";
  lines: LedgerLine[];
};

export type SalesSummary = {
  orderCount: number;
  itemCount: number;
  grossRevenue: number;
  tax: number;
  deliveryFees: number;
  averageTicket: number;
  cashTotal: number;
  nonCashTotal: number;
  byChannel: Record<OrderChannel, { count: number; revenue: number }>;
  byProduct: { name: string; qty: number; revenue: number }[];
  byDay: { date: string; revenue: number; orders: number }[];
};

const ACCOUNTS = {
  cash: "1-1100 Kas di laci kasir",
  bank: "1-1200 Bank",
  receivable: "1-1300 Piutang payment gateway",
  depositLiability: "2-1200 Pendapatan diterima di muka — DP",
  taxPayable: "2-1300 Utang pajak PBJT",
  beverageRevenue: "4-1100 Penjualan minuman",
  deliveryRevenue: "4-1300 Pendapatan pengiriman",
  depositRevenue: "4-1400 Pendapatan DP hangus",
  cashDifference: "6-1900 Selisih kas",
} as const;

export function paidOrders(orders: Order[]): Order[] {
  return orders.filter((order) => order.paymentStatus === "PAID" && order.status !== "CANCELLED");
}

export function summarizeSales(orders: Order[]): SalesSummary {
  const paid = paidOrders(orders);
  const byChannel: SalesSummary["byChannel"] = {
    QR: { count: 0, revenue: 0 },
    POS: { count: 0, revenue: 0 },
    DELIVERY: { count: 0, revenue: 0 },
  };
  const productMap = new Map<string, { qty: number; revenue: number }>();
  const dayMap = new Map<string, { revenue: number; orders: number }>();

  let grossRevenue = 0;
  let tax = 0;
  let deliveryFees = 0;
  let cashTotal = 0;
  let nonCashTotal = 0;
  let itemCount = 0;

  for (const order of paid) {
    grossRevenue += order.subtotal;
    tax += order.tax;
    deliveryFees += order.deliveryFee;
    if (order.paymentMethod === "CASH") cashTotal += order.total;
    else nonCashTotal += order.total;

    byChannel[order.channel].count += 1;
    byChannel[order.channel].revenue += order.subtotal;

    const day = order.createdAt.slice(0, 10);
    const dayEntry = dayMap.get(day) ?? { revenue: 0, orders: 0 };
    dayEntry.revenue += order.subtotal;
    dayEntry.orders += 1;
    dayMap.set(day, dayEntry);

    for (const item of order.items) {
      itemCount += item.qty;
      const current = productMap.get(item.name) ?? { qty: 0, revenue: 0 };
      current.qty += item.qty;
      current.revenue += item.qty * item.unitPrice;
      productMap.set(item.name, current);
    }
  }

  return {
    orderCount: paid.length,
    itemCount,
    grossRevenue,
    tax,
    deliveryFees,
    averageTicket: paid.length === 0 ? 0 : Math.round((grossRevenue + deliveryFees + tax) / paid.length),
    cashTotal,
    nonCashTotal,
    byChannel,
    byProduct: [...productMap.entries()]
      .map(([name, value]) => ({ name, ...value }))
      .sort((a, b) => b.revenue - a.revenue),
    byDay: [...dayMap.entries()]
      .map(([date, value]) => ({ date, ...value }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function buildSalesJournal(orders: Order[]): LedgerEntry[] {
  return paidOrders(orders).map((order, index) => {
    const debitAccount =
      order.paymentMethod === "CASH"
        ? ACCOUNTS.cash
        : order.paymentMethod === "TRANSFER"
          ? ACCOUNTS.bank
          : ACCOUNTS.receivable;

    const lines: LedgerLine[] = [
      { account: debitAccount, debit: order.total, credit: 0 },
      { account: ACCOUNTS.beverageRevenue, debit: 0, credit: order.subtotal },
    ];
    if (order.deliveryFee > 0) {
      lines.push({ account: ACCOUNTS.deliveryRevenue, debit: 0, credit: order.deliveryFee });
    }
    if (order.tax > 0) {
      lines.push({ account: ACCOUNTS.taxPayable, debit: 0, credit: order.tax });
    }

    return {
      id: `JE-${order.createdAt.slice(0, 10).replace(/-/g, "")}-${String(index + 1).padStart(3, "0")}`,
      date: order.createdAt.slice(0, 10),
      ref: order.number,
      description: `${order.channel} ${order.number} — ${order.items.length} jenis item`,
      status: "POSTED" as const,
      lines,
    };
  });
}

export function buildDepositJournal(reservations: Reservation[]): LedgerEntry[] {
  return reservations
    .filter((reservation) => reservation.depositPaid > 0)
    .map((reservation, index) => ({
      id: `JE-DP-${reservation.code}-${String(index + 1).padStart(2, "0")}`,
      date: reservation.createdAt.slice(0, 10),
      ref: reservation.code,
      description: `DP reservasi ${reservation.name} — ${reservation.partySize} orang`,
      status: "POSTED" as const,
      lines: [
        { account: ACCOUNTS.bank, debit: reservation.depositPaid, credit: 0 },
        { account: ACCOUNTS.depositLiability, debit: 0, credit: reservation.depositPaid },
      ],
    }));
}

export function buildShiftJournal(shift: Shift): LedgerEntry[] {
  if (shift.status !== "CLOSED" || !shift.variance) return [];
  const variance = shift.variance;
  return [
    {
      id: `JE-${shift.number}-VAR`,
      date: (shift.closedAt ?? shift.openedAt).slice(0, 10),
      ref: shift.number,
      description: `Selisih kas shift ${shift.number}`,
      status: "POSTED",
      lines:
        variance > 0
          ? [
              { account: ACCOUNTS.cash, debit: variance, credit: 0 },
              { account: ACCOUNTS.cashDifference, debit: 0, credit: variance },
            ]
          : [
              { account: ACCOUNTS.cashDifference, debit: Math.abs(variance), credit: 0 },
              { account: ACCOUNTS.cash, debit: 0, credit: Math.abs(variance) },
            ],
    },
  ];
}

export function assertBalanced(entry: LedgerEntry): boolean {
  const debit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = entry.lines.reduce((sum, line) => sum + line.credit, 0);
  return debit === credit;
}

export function accountTotals(entries: LedgerEntry[]): { account: string; debit: number; credit: number }[] {
  const map = new Map<string, { debit: number; credit: number }>();
  for (const entry of entries) {
    for (const line of entry.lines) {
      const current = map.get(line.account) ?? { debit: 0, credit: 0 };
      current.debit += line.debit;
      current.credit += line.credit;
      map.set(line.account, current);
    }
  }
  return [...map.entries()].map(([account, value]) => ({ account, ...value }));
}
