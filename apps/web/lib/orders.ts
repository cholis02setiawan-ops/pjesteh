"use client";

/**
 * Local-first order store.
 *
 * This is a browser demo store backed by localStorage. It is intentionally
 * small and deterministic so the QR -> cashier -> kitchen -> report flow can be
 * exercised without a database. It is NOT a replacement for the server API.
 */

export const ORDER_STORAGE_KEY = "tehkita_orders_v1";
export const ORDERS_EVENT = "tehkita:orders";

export type OrderChannel = "QR" | "POS" | "DELIVERY";
export type OrderStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";
export type PaymentMethod = "CASH" | "QRIS" | "TRANSFER";
export type PaymentStatus = "UNPAID" | "PAID" | "REFUNDED";

export type OrderModifier = { id: string; name: string; priceDelta: number };

export type OrderItem = {
  productId: string;
  name: string;
  variantId: string;
  variantName: string;
  qty: number;
  unitPrice: number;
  modifiers: OrderModifier[];
  note?: string;
};

export type Order = {
  id: string;
  number: string;
  channel: OrderChannel;
  outletCode: string;
  tableCode?: string;
  customerName?: string;
  phone?: string;
  address?: string;
  zoneName?: string;
  courierName?: string;
  etaMinutes?: number;
  note?: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  serviceCharge: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  shiftId?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
  completedAt?: string;
  cancelledAt?: string;
};

export type CreateOrderInput = {
  channel: OrderChannel;
  outletCode: string;
  tableCode?: string;
  customerName?: string;
  phone?: string;
  address?: string;
  zoneName?: string;
  courierName?: string;
  etaMinutes?: number;
  note?: string;
  items: OrderItem[];
  deliveryFee?: number;
  paymentMethod?: PaymentMethod;
  paid?: boolean;
  shiftId?: string;
  createdAt?: string;
  status?: OrderStatus;
};

export const TAX_RATE = 0.1;

const STATUS_FLOW: Record<OrderStatus, OrderStatus | null> = {
  PENDING_PAYMENT: "CONFIRMED",
  CONFIRMED: "PREPARING",
  PREPARING: "READY",
  READY: "COMPLETED",
  COMPLETED: null,
  CANCELLED: null,
};

export function calculateTotals(items: Pick<OrderItem, "qty" | "unitPrice">[], deliveryFee = 0) {
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  const serviceCharge = 0;
  const fee = Math.max(0, Math.round(deliveryFee));
  return {
    subtotal,
    tax,
    serviceCharge,
    deliveryFee: fee,
    total: subtotal + tax + serviceCharge + fee,
  };
}

export function createId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${random}`;
}

export function orderNumberFor(outletCode: string, existing: Order[], at = new Date()): string {
  const day = at.toISOString().slice(0, 10).replace(/-/g, "");
  const prefix = `${outletCode}-${day}-`;
  const highest = existing.reduce((max, order) => {
    if (!order.number.startsWith(prefix)) return max;
    const sequence = Number.parseInt(order.number.slice(prefix.length), 10);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(4, "0")}`;
}

export function nextStatus(status: OrderStatus): OrderStatus | null {
  return STATUS_FLOW[status];
}

export function canCancel(status: OrderStatus): boolean {
  return status === "PENDING_PAYMENT" || status === "CONFIRMED";
}

export function loadOrders(): Order[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Order[];
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function saveOrders(orders: Order[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(orders));
  window.dispatchEvent(new CustomEvent(ORDERS_EVENT));
}

export function subscribeOrders(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === ORDER_STORAGE_KEY) listener();
  };
  window.addEventListener(ORDERS_EVENT, listener);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener(ORDERS_EVENT, listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", listener);
  };
}

export function createOrder(input: CreateOrderInput): Order {
  const orders = loadOrders();
  const at = input.createdAt ?? new Date().toISOString();
  const paid = input.paid ?? false;
  const totals = calculateTotals(input.items, input.deliveryFee ?? 0);
  const status =
    input.status ??
    (paid ? "CONFIRMED" : "PENDING_PAYMENT");

  const order: Order = {
    id: createId("ord"),
    number: orderNumberFor(input.outletCode, orders, new Date(at)),
    channel: input.channel,
    outletCode: input.outletCode,
    tableCode: input.tableCode,
    customerName: input.customerName,
    phone: input.phone,
    address: input.address,
    zoneName: input.zoneName,
    courierName: input.courierName,
    etaMinutes: input.etaMinutes,
    note: input.note,
    items: input.items,
    ...totals,
    status,
    paymentMethod: input.paymentMethod ?? "CASH",
    paymentStatus: paid ? "PAID" : "UNPAID",
    shiftId: input.shiftId,
    createdAt: at,
    updatedAt: at,
    paidAt: paid ? at : undefined,
  };

  saveOrders([order, ...orders]);
  return order;
}

export function updateOrder(id: string, patch: Partial<Order>): Order | null {
  const orders = loadOrders();
  let updated: Order | null = null;
  const next = orders.map((order) => {
    if (order.id !== id) return order;
    updated = { ...order, ...patch, updatedAt: new Date().toISOString() };
    return updated;
  });
  if (updated) saveOrders(next);
  return updated;
}

export function advanceOrder(id: string): Order | null {
  const order = loadOrders().find((item) => item.id === id);
  if (!order) return null;
  const next = nextStatus(order.status);
  if (!next) return order;
  const patch: Partial<Order> = { status: next };
  if (next === "COMPLETED") patch.completedAt = new Date().toISOString();
  return updateOrder(id, patch);
}

export function payOrder(
  id: string,
  method: PaymentMethod,
  options: { shiftId?: string } = {},
): Order | null {
  const order = loadOrders().find((item) => item.id === id);
  if (!order) return null;
  if (order.paymentStatus === "PAID") return order;
  if (order.status !== "PENDING_PAYMENT" && order.status !== "CONFIRMED") return order;

  return updateOrder(id, {
    paymentStatus: "PAID",
    paymentMethod: method,
    status: order.status === "PENDING_PAYMENT" ? "CONFIRMED" : order.status,
    paidAt: new Date().toISOString(),
    shiftId: options.shiftId ?? order.shiftId,
  });
}

export function cancelOrder(id: string): Order | null {
  const order = loadOrders().find((item) => item.id === id);
  if (!order || !canCancel(order.status)) return null;
  return updateOrder(id, {
    status: "CANCELLED",
    cancelledAt: new Date().toISOString(),
    paymentStatus: order.paymentStatus === "PAID" ? "REFUNDED" : order.paymentStatus,
  });
}

export function resetOrders(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ORDER_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(ORDERS_EVENT));
}

export function statusLabel(status: OrderStatus): string {
  switch (status) {
    case "PENDING_PAYMENT":
      return "Menunggu bayar";
    case "CONFIRMED":
      return "Dikonfirmasi";
    case "PREPARING":
      return "Dibuat";
    case "READY":
      return "Siap";
    case "COMPLETED":
      return "Selesai";
    case "CANCELLED":
      return "Dibatalkan";
  }
}

export function channelLabel(channel: OrderChannel): string {
  switch (channel) {
    case "QR":
      return "QR meja";
    case "POS":
      return "Kasir";
    case "DELIVERY":
      return "Antar";
  }
}
