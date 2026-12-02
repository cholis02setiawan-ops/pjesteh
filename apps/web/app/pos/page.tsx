"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "@/lib/data";
import { formatIDR } from "@/lib/money";
import { ProductImage } from "@/lib/ProductImage";
import {
  type Order,
  type PaymentMethod,
} from "@/lib/orders";
import {
  ApiError,
  apiRequest,
  DEFAULT_OUTLET_CODE,
  getApiSession,
  TENANT_SLUG,
  toApiPaymentMethod,
  toWebOrder,
  toWebProduct,
  type ApiOrder,
  type ApiProduct,
  type ApiShift,
} from "@/lib/api";

type PosLine = { key: string; productId: string; variantId: string; qty: number };

function activeOutletCode(): string {
  return getApiSession()?.user.outlet ?? DEFAULT_OUTLET_CODE;
}

export default function POS() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [shift, setShift] = useState<ApiShift | null>(null);
  const [shiftReady, setShiftReady] = useState(false);
  const [closedSummary, setClosedSummary] = useState<ApiShift | null>(null);
  const [cart, setCart] = useState<PosLine[]>([]);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [tendered, setTendered] = useState("");
  const [search, setSearch] = useState("");
  const [floatInput, setFloatInput] = useState("500000");
  const [countedInput, setCountedInput] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [lastChange, setLastChange] = useState(0);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const checkoutRequest = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    const session = getApiSession();
    const outletCode = session?.user.outlet ?? DEFAULT_OUTLET_CODE;
    if (session?.mode === "demo") {
      setOnline(false);
      setError("Mode demo lokal: katalog, pesanan, shift, dan pembayaran memerlukan API/database aktif.");
      setShiftReady(true);
      return () => {
        active = false;
      };
    }
    const sync = async () => {
      try {
        const [apiProducts, apiOrders, apiShift] = await Promise.all([
          apiRequest<ApiProduct[]>(`catalog/products?outletCode=${encodeURIComponent(outletCode)}&tenantSlug=${encodeURIComponent(TENANT_SLUG)}`),
          apiRequest<ApiOrder[]>(`orders?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true }),
          apiRequest<ApiShift | null>(`shifts/current?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true }),
        ]);
        if (!active) return;
        setProducts(apiProducts.map(toWebProduct));
        setOrders(apiOrders.map(toWebOrder));
        setShift(apiShift);
        setNeedsLogin(false);
        setOnline(true);
        setError("");
      } catch (cause) {
        if (!active) return;
        setOnline(false);
        setNeedsLogin(cause instanceof ApiError && cause.status === 401);
        setError(
          cause instanceof Error
            ? cause.message
            : "Gagal memuat data server. Pastikan API dan database aktif.",
        );
      } finally {
        if (active) setShiftReady(true);
      }
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    setOnline(navigator.onLine);
    void sync();
    const timer = window.setInterval(() => void sync(), 5_000);
    window.addEventListener("focus", sync);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const demoSession = getApiSession()?.mode === "demo";
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query),
    );
  }, [products, search]);

  const detailed = cart.flatMap((line) => {
    const product = products.find((item) => item.id === line.productId);
    if (!product) return [];
    const variant = product.variants?.find((item) => item.id === line.variantId);
    return [{ ...line, product, price: product.price + (variant?.priceDelta ?? 0) }];
  });
  const subtotal = detailed.reduce((sum, line) => sum + line.price * line.qty, 0);
  const tax = Math.round(subtotal * 0.1);
  const total = subtotal + tax;
  const tender = Number.parseInt(tendered || "0", 10) || 0;
  const change = tender - total;
  const pending = orders.filter(
    (order) => order.status === "PENDING_PAYMENT" && order.paymentStatus === "UNPAID",
  );
  const active = orders.filter(
    (order) => order.status === "CONFIRMED" || order.status === "PREPARING" || order.status === "READY",
  );
  const shiftExpected = shift?.expectedCash ?? 0;

  function add(product: Product) {
    setCart((current) => {
      const variantId = product.variants?.[0]?.id;
      if (!variantId) return current;
      const key = `${product.id}|${variantId}`;
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) => (line.key === key ? { ...line, qty: line.qty + 1 } : line));
      }
      return [...current, { key, productId: product.id, variantId, qty: 1 }];
    });
  }

  function setLineVariant(key: string, variantId: string) {
    setCart((current) =>
      current.map((line) =>
        line.key === key
          ? { ...line, key: `${line.productId}|${variantId}`, variantId }
          : line,
      ),
    );
  }

  async function completeSale() {
    if (!shift) {
      setError("Buka shift dulu sebelum menerima pembayaran.");
      return;
    }
    if (detailed.length === 0) return;
    if (method === "CASH" && tender < total) {
      setError("Uang diterima kurang dari total.");
      return;
    }
    const outletCode = activeOutletCode();
    const fingerprint = JSON.stringify({
      outletCode,
      shiftId: shift.id,
      items: detailed.map((line) => ({
        productId: line.product.id,
        variantId: line.variantId,
        qty: line.qty,
      })),
    });
    const checkout =
      checkoutRequest.current?.fingerprint === fingerprint
        ? checkoutRequest.current
        : { fingerprint, key: crypto.randomUUID() };
    checkoutRequest.current = checkout;
    try {
      const order = await apiRequest<ApiOrder>("orders/staff", {
        method: "POST",
        authenticated: true,
        headers: { "Idempotency-Key": checkout.key },
        body: JSON.stringify({
          channel: "POS",
          outletCode,
          tenantSlug: TENANT_SLUG,
          shiftId: shift.id,
          customerName: "Pelanggan kasir",
          items: detailed.map((line) => ({
            productId: line.product.id,
            variantId: line.variantId,
            qty: line.qty,
          })),
        }),
      });
      const paid = await apiRequest<ApiOrder>(`orders/${order.id}/pay`, {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({ method: toApiPaymentMethod(method), shiftId: shift.id }),
      });
      checkoutRequest.current = null;
      setLastOrder(toWebOrder(paid));
      setLastChange(Math.max(0, tender - total));
      setCart([]);
      setTendered("");
      await refreshServerData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pembayaran gagal disimpan di server.");
      await refreshServerData();
    }
  }

  async function settleQr(order: Order, paymentMethod: PaymentMethod) {
    if (!shift) {
      setError("Buka shift dulu sebelum menerima pembayaran.");
      return;
    }
    try {
      await apiRequest<ApiOrder>(`orders/${order.id}/pay`, {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({ method: toApiPaymentMethod(paymentMethod), shiftId: shift.id }),
      });
      setError("");
      await refreshServerData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pembayaran gagal dicatat.");
    }
  }

  async function refreshServerData() {
    try {
      const outletCode = activeOutletCode();
      const [apiOrders, apiShift] = await Promise.all([
        apiRequest<ApiOrder[]>(`orders?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true }),
        apiRequest<ApiShift | null>(`shifts/current?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true }),
      ]);
      setOrders(apiOrders.map(toWebOrder));
      setShift(apiShift);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menyegarkan data.");
    }
  }

  async function submitOpenShift() {
    const amount = Number.parseInt(floatInput || "0", 10) || 0;
    if (amount < 0) {
      setError("Modal awal tidak boleh negatif.");
      return;
    }
    try {
      const outletCode = activeOutletCode();
      const opened = await apiRequest<ApiShift>("shifts", {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({ outletCode, openingFloat: amount }),
      });
      setShift(opened);
      setClosedSummary(null);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Shift gagal dibuka.");
    }
  }

  async function submitCashMovement(type: "IN" | "OUT") {
    if (!shift) return;
    const amount = Number.parseInt(cashAmount || "0", 10) || 0;
    if (amount <= 0) {
      setError("Nominal kas harus lebih dari 0.");
      return;
    }
    try {
      const result = await apiRequest<{ shift: ApiShift }>(`shifts/${shift.id}/movements`, {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({ type, amount, note: cashNote }),
      });
      setShift(result.shift);
      setCashAmount("");
      setCashNote("");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Mutasi kas gagal disimpan.");
    }
  }

  async function submitCloseShift() {
    if (!shift) return;
    const counted = Number.parseInt(countedInput || "0", 10);
    if (Number.isNaN(counted) || counted < 0) {
      setError("Isi hasil hitung fisik kas.");
      return;
    }
    try {
      const closed = await apiRequest<ApiShift>(`shifts/${shift.id}/close`, {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({ countedCash: counted }),
      });
      setClosedSummary(closed);
      setShift(null);
      setCountedInput("");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Shift gagal ditutup.");
    }
  }

  if (!shiftReady) {
    return <div className="mx-auto max-w-[1280px] px-4 py-8 text-sm text-stone-500">Memuat POS…</div>;
  }

  if (needsLogin || !getApiSession()) {
    return (
      <div className="mx-auto max-w-[560px] px-4 py-10">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-lg font-bold">Login diperlukan untuk POS</h1>
          <p className="mt-2 text-sm text-stone-700">POS mengambil produk, pesanan, pembayaran, dan shift dari API/database.</p>
          <Link href="/login" className="mt-4 inline-flex rounded-full bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Login staf →
          </Link>
          {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
        </div>
      </div>
    );
  }

  if (!shift) {
    return (
      <div className="mx-auto max-w-[560px] px-4 py-10">
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h1 className="text-lg font-bold">Buka shift kasir</h1>
          <p className="mt-1 text-sm text-stone-600">
            Shift disimpan di database dan dipakai untuk rekonsiliasi pembayaran tunai.
          </p>

          {closedSummary && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
              <div className="font-semibold">Shift {closedSummary.number} ditutup</div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-xs text-stone-700">
                <span>Kas seharusnya</span>
                <span className="text-right">{formatIDR(closedSummary.expectedCash ?? 0)}</span>
                <span>Kas fisik</span>
                <span className="text-right">{formatIDR(closedSummary.countedCash ?? 0)}</span>
                <span className="font-semibold">Selisih</span>
                <span
                  className={`text-right font-semibold ${
                    (closedSummary.variance ?? 0) === 0 ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {formatIDR(closedSummary.variance ?? 0)}
                </span>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <label className="block text-sm">
              Modal awal kas
              <input
                inputMode="numeric"
                value={floatInput}
                onChange={(event) => setFloatInput(event.target.value.replace(/\D/g, ""))}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2"
              />
            </label>
            <button
              onClick={submitOpenShift}
              disabled={demoSession}
              className="w-full rounded-full bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {demoSession ? "Shift tidak tersedia di mode demo" : "Buka shift"}
            </button>
          </div>
          {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-3 py-4 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-bold">POS Kasir</h1>
        <span className="rounded-full border bg-white px-3 py-1.5 text-xs">
          {shift.number} · {shift.staffName}
        </span>
        <span className="rounded-full bg-stone-900 px-3 py-1.5 text-xs text-white">
          Kas seharusnya {formatIDR(shiftExpected)}
        </span>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
          {online ? "Terhubung ke API" : "API tidak terjangkau"} · transaksi tersimpan di database
        </span>
        <div className="ml-auto flex gap-1.5">
          <Link
            href="/kds"
            className="rounded-full border bg-white px-3 py-1.5 text-xs hover:bg-stone-50"
          >
            Layar dapur
          </Link>
        </div>
      </div>

      {lastOrder && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
          <span className="font-semibold">Pembayaran tercatat:</span>
          <span>{lastOrder.number}</span>
          <span>· {formatIDR(lastOrder.total)}</span>
          {lastOrder.paymentMethod === "CASH" && (
            <span className="text-stone-600">· kembalian {formatIDR(lastChange)}</span>
          )}
          <Link href="/kds" className="ml-auto rounded-full bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white">
            Lihat di dapur →
          </Link>
          <button onClick={() => setLastOrder(null)} className="text-xs text-stone-500 underline">
            tutup
          </button>
        </div>
      )}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-3">
            <div className="flex items-center gap-2">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari produk / SKU..."
                className="flex-1 rounded-full border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm outline-none focus:border-teal-600 focus:bg-white"
              />
              <span className="rounded-full border px-3 py-2 text-xs text-stone-500">
                {filtered.length} produk
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((product) => (
                <button
                  key={product.id}
                  onClick={() => add(product)}
                  className="rounded-2xl border border-stone-200 bg-gradient-to-br from-white to-stone-50 p-3 text-left transition hover:border-teal-300"
                >
                  <ProductImage
                    src={product.image}
                    emoji={product.image}
                    alt={product.name}
                    rounded=""
                    className="mb-1 h-16 w-full"
                  />
                  <div className="mt-1 text-sm font-semibold leading-tight">{product.name}</div>
                  <div className="text-xs text-stone-500">{product.sku}</div>
                  <div className="mt-1 text-sm font-bold">{formatIDR(product.price)}</div>
                </button>
              ))}
            </div>
            {filtered.length === 0 && (
              <div className="mt-3 rounded-xl border border-dashed p-4 text-center text-sm text-stone-500">
                Produk tidak ditemukan.
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Pesanan QR menunggu pembayaran</div>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                {pending.length} antrean
              </span>
            </div>
            <div className="mt-2 space-y-2">
              {pending.length === 0 ? (
                <div className="rounded-xl border border-dashed p-3 text-center text-xs text-stone-500">
                  Tidak ada pesanan QR yang menunggu pembayaran.
                </div>
              ) : (
                pending.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-stone-900">
                        {order.number} · {order.tableCode ?? order.channel}
                      </div>
                      <div className="text-stone-600">
                        {order.customerName} · {order.items.reduce((sum, item) => sum + item.qty, 0)} item ·{" "}
                        {formatIDR(order.total)}
                      </div>
                    </div>
                    <button
                      onClick={() => settleQr(order, "CASH")}
                      className="rounded-full bg-stone-900 px-3 py-1.5 font-semibold text-white"
                    >
                      Tunai
                    </button>
                    <button
                      onClick={() => settleQr(order, "QRIS")}
                      className="rounded-full border border-stone-300 bg-white px-3 py-1.5 font-semibold"
                    >
                      QRIS (simulasi)
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-3">
            <div className="text-sm font-semibold">Pesanan aktif</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {active.length === 0 ? (
                <div className="rounded-xl border border-dashed p-3 text-center text-xs text-stone-500 sm:col-span-2">
                  Belum ada pesanan yang diproses.
                </div>
              ) : (
                active.map((order) => (
                  <div key={order.id} className="rounded-xl border border-stone-200 px-3 py-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">{order.number}</span>
                      <span className="text-stone-500">{order.channel}</span>
                    </div>
                    <div className="text-stone-600">
                      {order.status} · {formatIDR(order.total)} ·{" "}
                      {order.paymentStatus === "PAID" ? "Lunas" : "Belum bayar"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-[68px]">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="font-semibold">Keranjang kasir</div>
            <div className="mt-2 max-h-[260px] space-y-1.5 overflow-auto">
              {detailed.length === 0 ? (
                <div className="rounded-xl border border-dashed p-4 text-center text-sm text-stone-500">
                  Belum ada item — ketuk produk di kiri.
                </div>
              ) : (
                detailed.map((line) => (
                  <div key={line.key} className="rounded-xl border border-stone-100 px-2 py-2 text-sm">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium leading-tight">{line.product.name}</div>
                        <select
                          value={line.variantId}
                          onChange={(event) => setLineVariant(line.key, event.target.value)}
                          className="mt-1 rounded-full border border-stone-200 px-2 py-0.5 text-xs"
                          aria-label={`Varian ${line.product.name}`}
                        >
                {(line.product.variants ?? []).map((variant) => (
                            <option key={variant.id} value={variant.id}>
                              {variant.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className="font-medium">{formatIDR(line.price * line.qty)}</span>
                      <button
                        onClick={() =>
                          setCart((current) =>
                            current.flatMap((item) =>
                              item.key === line.key
                                ? item.qty > 1
                                  ? [{ ...item, qty: item.qty - 1 }]
                                  : []
                                : [item],
                            ),
                          )
                        }
                        className="h-7 w-7 rounded-full border"
                        aria-label="Kurangi"
                      >
                        −
                      </button>
                      <button
                        onClick={() =>
                          setCart((current) =>
                            current.map((item) =>
                              item.key === line.key ? { ...item, qty: item.qty + 1 } : item,
                            ),
                          )
                        }
                        className="h-7 w-7 rounded-full border"
                        aria-label="Tambah"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-3 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-stone-500">Subtotal</span>
                <span>{formatIDR(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">PBJT 10%</span>
                <span>{formatIDR(tax)}</span>
              </div>
              <div className="flex justify-between text-base font-bold">
                <span>Total</span>
                <span>{formatIDR(total)}</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {(["CASH", "QRIS", "TRANSFER"] as const).map((paymentMethod) => (
                <button
                  key={paymentMethod}
                  onClick={() => setMethod(paymentMethod)}
                  className={`rounded-full border py-2 text-xs font-semibold ${
                    method === paymentMethod
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-stone-200 bg-white"
                  }`}
                >
                  {paymentMethod}
                </button>
              ))}
            </div>

            {method === "CASH" ? (
              <>
                <input
                  value={tendered}
                  onChange={(event) => setTendered(event.target.value.replace(/\D/g, ""))}
                  placeholder="Uang diterima"
                  inputMode="numeric"
                  className="mt-2 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
                />
                <div className="mt-1 flex justify-between text-xs">
                  <span className="text-stone-500">Kembalian</span>
                  <span className={`font-bold ${change < 0 ? "text-red-600" : "text-emerald-700"}`}>
                    {formatIDR(Math.max(0, change))}
                  </span>
                </div>
              </>
            ) : (
              <p className="mt-2 rounded-xl border border-dashed bg-stone-50 p-3 text-center text-xs text-stone-500">
                {method} disimulasikan — tidak ada gateway pembayaran.
              </p>
            )}

            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setCart([]);
                  setTendered("");
                }}
                className="rounded-full border py-2 text-sm"
              >
                Kosongkan
              </button>
              <button
                disabled={detailed.length === 0 || (method === "CASH" && change < 0)}
                onClick={completeSale}
                className="rounded-full bg-amber-400 py-2 text-sm font-semibold text-stone-900 hover:bg-amber-300 disabled:opacity-50"
              >
                Bayar
              </button>
            </div>
            {error && <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
            <p className="mt-2 text-[11px] text-stone-500">
              Tidak ada cetak struk/ESC-POS di demo ini. Nomor pesanan ditampilkan di layar.
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-900 p-4 text-white">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Kas & shift</div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{shift.number}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-white/15 bg-white/5 p-2">
                <div className="text-stone-400">Modal awal</div>
                <div className="font-semibold">{formatIDR(shift.openingFloat)}</div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 p-2">
                <div className="text-stone-400">Kas seharusnya</div>
                <div className="font-semibold">{formatIDR(shiftExpected)}</div>
              </div>
            </div>

            <div className="mt-3 flex gap-1.5">
              <input
                value={cashAmount}
                onChange={(event) => setCashAmount(event.target.value.replace(/\D/g, ""))}
                placeholder="Nominal"
                className="w-24 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-stone-400"
              />
              <input
                value={cashNote}
                onChange={(event) => setCashNote(event.target.value)}
                placeholder="Catatan kas"
                className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-stone-400"
              />
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                onClick={() => submitCashMovement("IN")}
                className="rounded-full border border-white/20 bg-white/10 py-1.5 text-xs"
              >
                Kas masuk
              </button>
              <button
                onClick={() => submitCashMovement("OUT")}
                className="rounded-full border border-white/20 bg-white/10 py-1.5 text-xs"
              >
                Kas keluar
              </button>
            </div>

            {shift.movements.length > 0 && (
              <div className="mt-2 max-h-24 space-y-1 overflow-auto text-[11px] text-stone-300">
                {shift.movements.map((movement) => (
                  <div key={movement.id} className="flex justify-between gap-2">
                    <span>
                      {movement.type === "IN" ? "Masuk" : "Keluar"} · {movement.note}
                    </span>
                    <span>{formatIDR(movement.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 border-t border-white/15 pt-3">
              <label className="text-xs text-stone-300" htmlFor="hitung-kas">
                Hitung fisik kas saat tutup shift
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  id="hitung-kas"
                  value={countedInput}
                  onChange={(event) => setCountedInput(event.target.value.replace(/\D/g, ""))}
                  placeholder={String(shiftExpected)}
                  className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-stone-400"
                />
                <button
                  onClick={submitCloseShift}
                  className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-semibold text-stone-900"
                >
                  Tutup shift
                </button>
              </div>
              <p className="mt-1 text-[11px] text-stone-400">
                Selisih kas otomatis muncul di jurnal admin.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
