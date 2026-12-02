import type { Order, OrderChannel, OrderStatus, PaymentMethod } from "./orders";
import type { Product } from "./data";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(/\/$/, "");
export const TENANT_SLUG = process.env.NEXT_PUBLIC_TENANT_SLUG || "esteh";
export const DEFAULT_OUTLET_CODE = process.env.NEXT_PUBLIC_DEFAULT_OUTLET_CODE || "KRW01";
export const LOCAL_DEMO_LOGIN_ENABLED =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_DEMO_LOGIN === "true";

export type ApiProduct = {
  id: string;
  sku: string;
  name: string;
  type: Product["type"];
  price: number;
  imageUrl: string | null;
  durabilityMinutes: number | null;
  category: string;
  isActive?: boolean;
  variants: { id: string; name: string; priceDelta: number }[];
};

export type ApiOrderItem = {
  productId: string;
  name: string;
  variantId: string;
  variantName: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
};

export type ApiOrder = {
  id: string;
  number: string;
  channel: OrderChannel | "WEB";
  status: string;
  outletCode: string;
  tableCode?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  zoneName?: string;
  courierName?: string;
  etaMinutes?: number;
  note?: string;
  items: ApiOrderItem[];
  subtotal: number;
  tax: number;
  serviceCharge: number;
  deliveryFee: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  shiftId?: string | null;
  paymentStatus: "PAID" | "UNPAID";
  paymentMethod: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ApiShift = {
  id: string;
  number: string;
  outletCode: string;
  staffName: string;
  openingFloat: number;
  status: "OPEN" | "CLOSED" | "EXPIRED";
  openedAt: string;
  closedAt?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
  movements: { id: string; type: "IN" | "OUT"; amount: number; note: string; at: string }[];
};

export type ApiReport = {
  orderCount: number;
  itemCount: number;
  grossRevenue: number;
  tax: number;
  deliveryFees: number;
  averageTicket: number;
  cashTotal: number;
  nonCashTotal: number;
  byChannel: Record<string, { count: number; revenue: number }>;
  byProduct: { name: string; qty: number; revenue: number }[];
  byDay: { date: string; revenue: number; orders: number }[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { authenticated?: boolean } = {},
): Promise<T> {
  const { authenticated = false, headers, ...requestOptions } = options;
  const method = (requestOptions.method ?? "GET").toUpperCase();
  const isLoginRequest = path.replace(/^\/+/, "") === "auth/login";
  if (
    getApiSession()?.mode === "demo" &&
    !["GET", "HEAD", "OPTIONS"].includes(method) &&
    !isLoginRequest
  ) {
    throw new ApiError("Mode demo lokal tidak dapat mengubah data server. Gunakan login API dengan database aktif.", 403);
  }
  const token = authenticated ? getApiToken() : null;
  const response = await fetch(`${API_BASE}/${path.replace(/^\/+/, "")}`, {
    ...requestOptions,
    headers: {
      ...(requestOptions.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    cache: "no-store",
  });

  if (
    response.status === 401 &&
    authenticated &&
    typeof window !== "undefined" &&
    getApiSession()?.mode !== "demo"
  ) {
    clearApiSession();
  }

  if (!response.ok) {
    let message = `Permintaan gagal (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string | string[]; error?: string };
      const detail = payload.message ?? payload.error;
      if (Array.isArray(detail)) message = detail.join(", ");
      else if (detail) message = detail;
    } catch {
      // Keep the status-based message when the server response is not JSON.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export type ApiUser = {
  id: string;
  username: string;
  fullName: string;
  role: string;
  tenant: string;
  outlet: string | null;
};

type ApiSession = {
  accessToken: string;
  expiresAt: string;
  user: ApiUser;
  mode?: "api" | "demo";
};

const SESSION_KEY = "tehkita_api_session_v1";

function readApiSession(): ApiSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as ApiSession;
    const expiresAt = new Date(session.expiresAt).getTime();
    if (
      (!session.accessToken && session.mode !== "demo") ||
      !session.user ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      clearApiSession();
      return null;
    }
    return session;
  } catch {
    clearApiSession();
    return null;
  }
}

export function getApiToken(): string | null {
  const session = readApiSession();
  return session && session.mode !== "demo" ? session.accessToken : null;
}

export function getApiSession(): ApiSession | null {
  return readApiSession();
}

export function saveApiSession(accessToken: string, user: ApiUser, expiresIn = "8h"): void {
  const match = /^(\d+)(s|m|h|d)$/.exec(expiresIn);
  const unitMs = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;
  const duration = match
    ? Number(match[1]) * unitMs[match[2] as keyof typeof unitMs]
    : 8 * 3_600_000;
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      accessToken,
      user,
      expiresAt: new Date(Date.now() + duration).toISOString(),
      mode: "api",
    } satisfies ApiSession),
  );
  window.dispatchEvent(new CustomEvent("tehkita:api-auth"));
}

export function saveDemoSession(user: ApiUser): void {
  if (!LOCAL_DEMO_LOGIN_ENABLED) {
    throw new Error("Local demo login is disabled.");
  }
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      accessToken: "",
      user,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1_000).toISOString(),
      mode: "demo",
    } satisfies ApiSession),
  );
  window.dispatchEvent(new CustomEvent("tehkita:api-auth"));
}

export function clearApiSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new CustomEvent("tehkita:api-auth"));
}

function mapStatus(status: string): OrderStatus {
  if (status === "WAITING_PAYMENT") return "PENDING_PAYMENT";
  if (status === "IN_PROGRESS" || status === "PICKED_UP" || status === "DELIVERED") return "PREPARING";
  if (status === "AWAITING_CONFIRMATION") return "PENDING_PAYMENT";
  return status as OrderStatus;
}

function mapPaymentMethod(method: string): PaymentMethod {
  return method === "VA" || method === "E_WALLET" || method === "CARD" ? "TRANSFER" : method as PaymentMethod;
}

export function toWebOrder(order: ApiOrder): Order {
  return {
    id: order.id,
    number: order.number,
    channel: order.channel === "WEB" ? "DELIVERY" : order.channel,
    outletCode: order.outletCode,
    tableCode: order.tableCode,
    customerName: order.customerName,
    phone: order.customerPhone,
    address: order.deliveryAddress,
    zoneName: order.zoneName,
    courierName: order.courierName,
    etaMinutes: order.etaMinutes,
    note: order.note,
    items: order.items.map((item) => ({
      ...item,
      modifiers: [],
    })),
    subtotal: order.subtotal,
    tax: order.tax,
    serviceCharge: order.serviceCharge,
    deliveryFee: order.deliveryFee,
    total: order.total,
    status: mapStatus(order.status),
    paymentMethod: mapPaymentMethod(order.paymentMethod),
    paymentStatus: order.paymentStatus,
    shiftId: order.shiftId ?? undefined,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt ?? (order.paymentStatus === "PAID" ? order.updatedAt : undefined),
  };
}

export function toWebProduct(product: ApiProduct): Product & { variants: ApiProduct["variants"] } {
  const fallbackImage =
    product.type === "FOOD" ? "🍌" : product.type === "PACKAGED" ? "🧋" : "🍹";
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    type: product.type,
    durability_minutes: product.durabilityMinutes ?? 60,
    price: product.price,
    category: product.category,
    image: product.imageUrl || fallbackImage,
    is_active: product.isActive ?? true,
    variants: product.variants,
  };
}

export function toApiPaymentMethod(method: PaymentMethod): string {
  return method === "TRANSFER" ? "VA" : method;
}
