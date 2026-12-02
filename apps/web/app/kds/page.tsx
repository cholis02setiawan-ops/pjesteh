"use client";

import { useEffect, useMemo, useState } from "react";
import { statusLabel, type Order, type OrderStatus } from "@/lib/orders";
import {
  ApiError,
  apiRequest,
  DEFAULT_OUTLET_CODE,
  getApiSession,
  toWebOrder,
  type ApiOrder,
} from "@/lib/api";
import Link from "next/link";

const COLUMNS: { status: OrderStatus; title: string; hint: string }[] = [
  { status: "CONFIRMED", title: "Baru dikonfirmasi", hint: "Pembayaran sudah diterima" },
  { status: "PREPARING", title: "Sedang dibuat", hint: "Barista sedang mengerjakan" },
  { status: "READY", title: "Siap diserahkan", hint: "Panggil tamu / kurir" },
];

function elapsedLabel(createdAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 1) return "baru saja";
  return `${minutes} menit lalu`;
}

export default function KDS() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const session = getApiSession();
    if (session?.mode === "demo") {
      setLoading(false);
      setError("Mode demo lokal: antrean dapur hanya tersedia dari API/database aktif.");
      return () => {
        active = false;
      };
    }
    const outletCode = session?.user.outlet ?? DEFAULT_OUTLET_CODE;
    const sync = async () => {
      try {
        const result = await apiRequest<ApiOrder[]>(
          `orders?outletCode=${encodeURIComponent(outletCode)}`,
          { authenticated: true },
        );
        if (!active) return;
        setOrders(result.map(toWebOrder));
        setError("");
        setNeedsLogin(false);
      } catch (cause) {
        if (!active) return;
        setNeedsLogin(cause instanceof ApiError && cause.status === 401);
        setError(cause instanceof Error ? cause.message : "Pesanan gagal dimuat dari API.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void sync();
    const refreshTimer = window.setInterval(() => void sync(), 5_000);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.clearInterval(timer);
    };
  }, []);

  const board = useMemo(
    () =>
      COLUMNS.map((column) => ({
        ...column,
        orders: orders.filter((order) => order.status === column.status),
      })),
    [orders],
  );
  const activeCount = board.reduce((sum, column) => sum + column.orders.length, 0);
  const demoSession = getApiSession()?.mode === "demo";

  async function advance(order: Order) {
    const next: Partial<Record<OrderStatus, string>> = {
      CONFIRMED: "PREPARING",
      PREPARING: "READY",
      READY: "COMPLETED",
    };
    const status = next[order.status];
    if (!status) return;
    setUpdatingId(order.id);
    setError("");
    try {
      const updated = await apiRequest<ApiOrder>(`orders/${order.id}/status`, {
        method: "PATCH",
        authenticated: true,
        body: JSON.stringify({ status }),
      });
      setOrders((current) => current.map((item) => item.id === order.id ? toWebOrder(updated) : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Status pesanan gagal diperbarui.");
    } finally {
      setUpdatingId(null);
    }
  }

  if (!getApiSession() || needsLogin) {
    return (
      <div className="mx-auto max-w-[560px] px-4 py-10">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-lg font-bold">Login barista diperlukan</h1>
          <p className="mt-2 text-sm text-stone-700">KDS membaca dan memperbarui pesanan pada database bersama.</p>
          <Link href="/login" className="mt-4 inline-flex rounded-full bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Login staf →
          </Link>
          {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-bold">Layar Dapur (KDS)</h1>
        <span className="rounded-full bg-stone-900 px-3 py-1.5 text-xs text-white">{activeCount} pesanan aktif</span>
        <span className={`rounded-full border px-3 py-1.5 text-xs ${
          demoSession
            ? "border-amber-200 bg-amber-50 text-amber-900"
            : "border-emerald-200 bg-emerald-50 text-emerald-800"
        }`}>
          {demoSession ? "Mode demo · antrean tidak dimuat" : "Polling data API setiap 5 detik"}
        </span>
        <span className="rounded-full border bg-white px-3 py-1.5 text-xs text-stone-600">
          {demoSession ? "API/database diperlukan untuk antrean" : "Sinkron antar perangkat melalui PostgreSQL"}
        </span>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {loading && <p className="mt-3 text-sm text-stone-500">Memuat antrean dari server…</p>}

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {board.map((column) => (
          <section key={column.status} className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">{column.title}</h2>
              <span className="rounded-full border bg-white px-2 py-0.5 text-xs text-stone-600">
                {column.orders.length}
              </span>
            </div>
            <p className="text-[11px] text-stone-500">{column.hint}</p>

            <div className="mt-3 space-y-2">
              {column.orders.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-white/60 p-6 text-center text-xs text-stone-500">
                  Tidak ada pesanan.
                </div>
              ) : (
                column.orders.map((order) => {
                  const itemCount = order.items.reduce((sum, item) => sum + item.qty, 0);
                  return (
                    <article
                      key={order.id}
                      className={`rounded-2xl border-2 bg-white p-3 ${
                        order.status === "READY" ? "border-emerald-400" : "border-stone-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold">{order.number}</div>
                          <div className="text-xs text-stone-500">
                            {order.channel} · {order.tableCode ? `Meja ${order.tableCode}` : order.customerName} ·{" "}
                            {elapsedLabel(order.createdAt, now)}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            order.status === "READY"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                          }`}
                        >
                          {statusLabel(order.status)}
                        </span>
                      </div>

                      <ul className="mt-2 space-y-1 text-sm">
                        {order.items.map((item, index) => (
                          <li key={`${item.productId}-${index}`}>
                            <span className="font-semibold">{item.qty}×</span> {item.name} · {item.variantName}
                            {item.modifiers.length > 0 && (
                              <span className="block pl-5 text-xs text-stone-500">
                                {item.modifiers.map((mod) => mod.name).join(", ")}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {order.note && <p className="mt-1 text-xs text-amber-700">Catatan: {order.note}</p>}

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          disabled={updatingId === order.id}
                          onClick={() => void advance(order)}
                          className="flex-1 rounded-full bg-teal-700 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          {updatingId === order.id ? "Menyimpan…" : order.status === "CONFIRMED"
                            ? "Mulai buat →"
                            : order.status === "PREPARING"
                              ? "Tandai siap →"
                              : "Serahkan ✓"}
                        </button>
                        <span className="rounded-full border bg-stone-50 px-2 py-1 text-[11px] text-stone-600">
                          {itemCount} item
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-3 text-xs leading-5 text-stone-600">
        Pesanan QR yang belum dibayar tidak masuk KDS. Setelah kasir mencatat pembayaran, status pesanan terlihat
        oleh perangkat lain melalui API/database. QRIS yang dipilih kasir masih berupa pencatatan manual, tanpa
        payment gateway.
      </div>
    </div>
  );
}
