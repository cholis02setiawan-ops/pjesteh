"use client";

import { createId } from "./orders";
import { loadPolicies } from "./store";
import type { DepositPolicy } from "./data";

export const RESERVATION_KEY = "tehkita_reservations_v1";
export const RESERVATIONS_EVENT = "tehkita:reservations";

export type ReservationStatus =
  | "PENDING_DEPOSIT"
  | "CONFIRMED"
  | "SEATED"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

export type Reservation = {
  id: string;
  code: string;
  outletCode: string;
  name: string;
  phone: string;
  area: string;
  date: string;
  time: string;
  partySize: number;
  notes?: string;
  status: ReservationStatus;
  policyName: string;
  depositRequired: number;
  depositPaid: number;
  createdAt: string;
  updatedAt: string;
};

export type DepositQuote = {
  policy: DepositPolicy | null;
  amount: number;
  explanation: string;
};

export function isWeekend(date: string): boolean {
  const day = new Date(`${date}T12:00:00`).getDay();
  return day === 0 || day === 6;
}

export function quoteDeposit(input: {
  partySize: number;
  area: string;
  date: string;
  preOrderTotal?: number;
  policies?: DepositPolicy[];
}): DepositQuote {
  const policies = input.policies ?? loadPolicies();
  const weekend = isWeekend(input.date);
  const area = input.area.toLowerCase();

  const candidates = policies
    .filter((policy) => input.partySize >= policy.min_party_size && policy.calc_method !== "NONE")
    .map((policy) => {
      const scope = policy.scope.toLowerCase();
      let score = policy.priority;
      if (scope.includes("weekend") && !weekend) score -= 100;
      if (scope.includes("hari biasa") && weekend) score -= 100;
      if (scope.includes("lesehan") && !area.includes("lesehan")) score -= 100;
      return { policy, score };
    })
    .filter((candidate) => candidate.score > -50)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return {
      policy: null,
      amount: 0,
      explanation: "Tidak ada kebijakan DP yang berlaku untuk jumlah tamu ini.",
    };
  }

  const policy = candidates[0].policy;
  const preOrderTotal = input.preOrderTotal ?? 0;
  let amount = 0;
  if (policy.calc_method === "PER_PAX") amount = policy.value * input.partySize;
  if (policy.calc_method === "FLAT") amount = policy.value;
  if (policy.calc_method === "PERCENT") amount = Math.round((preOrderTotal * policy.value) / 100);

  if (policy.min_amount) amount = Math.max(amount, policy.min_amount);
  if (policy.max_amount) amount = Math.min(amount, policy.max_amount);
  amount = Math.max(0, Math.round(amount));

  const methodLabel =
    policy.calc_method === "PER_PAX"
      ? `${policy.value.toLocaleString("id-ID")} / orang × ${input.partySize}`
      : policy.calc_method === "FLAT"
        ? "nominal tetap"
        : policy.calc_method === "PERCENT"
          ? `${policy.value}% dari pra-pesan`
          : "tanpa DP";

  return {
    policy,
    amount,
    explanation: `${policy.name} — ${methodLabel}${policy.max_amount ? ` (maks. ${policy.max_amount.toLocaleString("id-ID")})` : ""}.`,
  };
}

export function loadReservations(): Reservation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RESERVATION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Reservation[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
      : [];
  } catch {
    return [];
  }
}

export function saveReservations(reservations: Reservation[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(RESERVATION_KEY, JSON.stringify(reservations));
  window.dispatchEvent(new CustomEvent(RESERVATIONS_EVENT));
}

export function subscribeReservations(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === RESERVATION_KEY) listener();
  };
  window.addEventListener(RESERVATIONS_EVENT, listener);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener(RESERVATIONS_EVENT, listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", listener);
  };
}

export function createReservation(input: {
  outletCode?: string;
  name: string;
  phone: string;
  area: string;
  date: string;
  time: string;
  partySize: number;
  notes?: string;
  policies?: DepositPolicy[];
}): Reservation {
  const quote = quoteDeposit({
    partySize: input.partySize,
    area: input.area,
    date: input.date,
    policies: input.policies,
  });
  const now = new Date().toISOString();
  const code = `RSV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const reservation: Reservation = {
    id: createId("rsv"),
    code,
    outletCode: input.outletCode ?? "KRW01",
    name: input.name.trim(),
    phone: input.phone.trim(),
    area: input.area,
    date: input.date,
    time: input.time,
    partySize: input.partySize,
    notes: input.notes,
    status: quote.amount > 0 ? "PENDING_DEPOSIT" : "CONFIRMED",
    policyName: quote.policy?.name ?? "Tanpa DP",
    depositRequired: quote.amount,
    depositPaid: 0,
    createdAt: now,
    updatedAt: now,
  };
  saveReservations([...loadReservations(), reservation]);
  return reservation;
}

export function updateReservation(id: string, patch: Partial<Reservation>): Reservation | null {
  let updated: Reservation | null = null;
  const next = loadReservations().map((reservation) => {
    if (reservation.id !== id) return reservation;
    updated = { ...reservation, ...patch, updatedAt: new Date().toISOString() };
    return updated;
  });
  if (updated) saveReservations(next);
  return updated;
}

export function payReservationDeposit(id: string): Reservation | null {
  const reservation = loadReservations().find((item) => item.id === id);
  if (!reservation) return null;
  return updateReservation(id, {
    status: "CONFIRMED",
    depositPaid: reservation.depositRequired,
  });
}

export function setReservationStatus(id: string, status: ReservationStatus): Reservation | null {
  return updateReservation(id, { status });
}

export function resetReservations(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(RESERVATION_KEY);
  window.dispatchEvent(new CustomEvent(RESERVATIONS_EVENT));
}

export function reservationStatusLabel(status: ReservationStatus): string {
  switch (status) {
    case "PENDING_DEPOSIT":
      return "Menunggu DP";
    case "CONFIRMED":
      return "Terkonfirmasi";
    case "SEATED":
      return "Duduk";
    case "COMPLETED":
      return "Selesai";
    case "CANCELLED":
      return "Batal";
    case "NO_SHOW":
      return "Tidak datang";
  }
}
