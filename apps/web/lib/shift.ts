"use client";

import { createId, loadOrders, type Order } from "./orders";

const SHIFT_KEY = "tehkita_shifts_v1";
export const SHIFTS_EVENT = "tehkita:shifts";

export type CashMovement = {
  id: string;
  type: "IN" | "OUT";
  amount: number;
  note: string;
  at: string;
};

export type Shift = {
  id: string;
  number: string;
  outletCode: string;
  staffName: string;
  openingFloat: number;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  closedAt?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
  movements: CashMovement[];
};

export function loadShifts(): Shift[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SHIFT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Shift[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveShifts(shifts: Shift[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SHIFT_KEY, JSON.stringify(shifts));
  window.dispatchEvent(new CustomEvent(SHIFTS_EVENT));
}

export function currentShift(): Shift | null {
  return loadShifts().find((shift) => shift.status === "OPEN") ?? null;
}

export function openShift(staffName: string, openingFloat: number, outletCode = "KRW01"): Shift {
  const existing = loadShifts();
  const open = existing.find((shift) => shift.status === "OPEN");
  if (open) return open;

  const now = new Date();
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  const todayCount = existing.filter((shift) => shift.openedAt.slice(0, 10) === now.toISOString().slice(0, 10)).length;
  const shift: Shift = {
    id: createId("shift"),
    number: `SHIFT-${day}-${String(todayCount + 1).padStart(2, "0")}`,
    outletCode,
    staffName: staffName.trim() || "Kasir",
    openingFloat: Math.max(0, Math.round(openingFloat)),
    status: "OPEN",
    openedAt: now.toISOString(),
    movements: [],
  };
  saveShifts([shift, ...existing]);
  return shift;
}

export function cashSalesFor(shiftId: string, orders: Order[] = loadOrders()): number {
  return orders
    .filter(
      (order) =>
        order.shiftId === shiftId &&
        order.paymentStatus === "PAID" &&
        order.paymentMethod === "CASH" &&
        order.status !== "CANCELLED",
    )
    .reduce((sum, order) => sum + order.total, 0);
}

export function expectedCash(shift: Shift, orders: Order[] = loadOrders()): number {
  const movements = shift.movements.reduce(
    (sum, movement) => sum + (movement.type === "IN" ? movement.amount : -movement.amount),
    0,
  );
  return shift.openingFloat + cashSalesFor(shift.id, orders) + movements;
}

export function addCashMovement(
  shiftId: string,
  type: CashMovement["type"],
  amount: number,
  note: string,
): Shift | null {
  const shifts = loadShifts();
  let updated: Shift | null = null;
  const next = shifts.map((shift) => {
    if (shift.id !== shiftId || shift.status !== "OPEN") return shift;
    updated = {
      ...shift,
      movements: [
        ...shift.movements,
        {
          id: createId("cash"),
          type,
          amount: Math.max(0, Math.round(amount)),
          note: note.trim() || (type === "IN" ? "Kas masuk" : "Kas keluar"),
          at: new Date().toISOString(),
        },
      ],
    };
    return updated;
  });
  if (updated) saveShifts(next);
  return updated;
}

export function closeShift(shiftId: string, countedCash: number): Shift | null {
  const shifts = loadShifts();
  let updated: Shift | null = null;
  const next = shifts.map((shift) => {
    if (shift.id !== shiftId || shift.status !== "OPEN") return shift;
    const expected = expectedCash(shift);
    const counted = Math.max(0, Math.round(countedCash));
    updated = {
      ...shift,
      status: "CLOSED",
      closedAt: new Date().toISOString(),
      countedCash: counted,
      expectedCash: expected,
      variance: counted - expected,
    };
    return updated;
  });
  if (updated) saveShifts(next);
  return updated;
}

export function resetShifts(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SHIFT_KEY);
  window.dispatchEvent(new CustomEvent(SHIFTS_EVENT));
}
