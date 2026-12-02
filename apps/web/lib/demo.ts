"use client";

import { products } from "./data";
import { getModifiers, getVariant, unitPrice } from "./pricing";
import { createOrder, loadOrders, type OrderItem } from "./orders";
import {
  loadReservations,
  quoteDeposit,
  saveReservations,
  type Reservation,
} from "./reservations";

function item(productId: string, variantId: string, modifierIds: string[], qty: number): OrderItem {
  const product = products.find((entry) => entry.id === productId) ?? products[0];
  const variant = getVariant(variantId);
  return {
    productId: product.id,
    name: product.name,
    variantId: variant.id,
    variantName: variant.name,
    qty,
    unitPrice: unitPrice(product, variantId, modifierIds),
    modifiers: getModifiers(modifierIds),
  };
}

function atToday(hour: number, minute: number): string {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

/** Seeds a small, coherent demo dataset. Returns false when data already exists. */
export function seedDemoData(): boolean {
  if (loadOrders().length > 0 || loadReservations().length > 0) return false;

  createOrder({
    channel: "QR",
    outletCode: "KRW01",
    tableCode: "M03",
    customerName: "Tamu M03",
    items: [item("p_esteh_original", "v_large", ["m_gula_less"], 2), item("p_pisgor", "v_reguler", [], 1)],
    paymentMethod: "CASH",
    paid: true,
    status: "COMPLETED",
    createdAt: atToday(9, 15),
  });

  createOrder({
    channel: "POS",
    outletCode: "KRW01",
    customerName: "Pelanggan kasir",
    items: [item("p_esteh_susu", "v_reguler", ["m_top_boba"], 1), item("p_mendoan", "v_reguler", [], 2)],
    paymentMethod: "QRIS",
    paid: true,
    status: "COMPLETED",
    createdAt: atToday(10, 5),
  });

  createOrder({
    channel: "QR",
    outletCode: "KRW01",
    tableCode: "M07",
    customerName: "Tamu M07",
    items: [item("p_esteh_lemon", "v_large", ["m_es_less"], 2)],
    paymentMethod: "QRIS",
    paid: true,
    status: "PREPARING",
    createdAt: atToday(11, 42),
  });

  createOrder({
    channel: "QR",
    outletCode: "KRW01",
    tableCode: "M11",
    customerName: "Tamu M11",
    items: [item("p_esteh_melati", "v_reguler", [], 3)],
    paymentMethod: "CASH",
    paid: false,
    status: "PENDING_PAYMENT",
    createdAt: atToday(11, 55),
  });

  createOrder({
    channel: "DELIVERY",
    outletCode: "KRW01",
    customerName: "Rina",
    phone: "0812-0000-0000",
    address: "Jl. Galuh Mas Raya No. 12, Karawang",
    zoneName: "Zona 2 · 3-7 km",
    etaMinutes: 18,
    items: [item("p_botol1l", "v_botol1l", [], 1), item("p_esteh_original", "v_reguler", [], 2)],
    paymentMethod: "TRANSFER",
    paid: true,
    status: "CONFIRMED",
    createdAt: atToday(12, 10),
  });

  const now = new Date().toISOString();
  const dateOne = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const dateTwo = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const quoteOne = quoteDeposit({ partySize: 8, area: "Lesehan", date: dateOne });
  const quoteTwo = quoteDeposit({ partySize: 6, area: "Indoor", date: dateTwo });
  const reservations: Reservation[] = [
    {
      id: "rsv_demo_1",
      code: "RSV-9F31",
      outletCode: "KRW01",
      name: "Keluarga Arif",
      phone: "0812-1111-2222",
      area: "Lesehan",
      date: dateOne,
      time: "19:00",
      partySize: 8,
      notes: "Merayakan ulang tahun, minta meja pojok.",
      status: quoteOne.amount > 0 ? "PENDING_DEPOSIT" : "CONFIRMED",
      policyName: quoteOne.policy?.name ?? "Tanpa DP",
      depositRequired: quoteOne.amount,
      depositPaid: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "rsv_demo_2",
      code: "RSV-7C20",
      outletCode: "KRW01",
      name: "Komunitas Kopi",
      phone: "0813-3333-4444",
      area: "Indoor",
      date: dateTwo,
      time: "16:30",
      partySize: 6,
      status: "CONFIRMED",
      policyName: quoteTwo.policy?.name ?? "Tanpa DP",
      depositRequired: quoteTwo.amount,
      depositPaid: quoteTwo.amount,
      createdAt: now,
      updatedAt: now,
    },
  ];
  saveReservations(reservations);
  return true;
}
