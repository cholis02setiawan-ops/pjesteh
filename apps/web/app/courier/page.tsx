"use client";

import { useEffect, useState } from "react";
import { formatIDR } from "@/lib/money";
import {
  loadOrders,
  statusLabel,
  subscribeOrders,
  updateOrder,
  type Order,
} from "@/lib/orders";

export default function Courier() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [courierName, setCourierName] = useState("Budi");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const sync = () => setOrders(loadOrders());
    sync();
    return subscribeOrders(sync);
  }, []);

  const deliveries = orders.filter((order) => order.channel === "DELIVERY");
  const active = deliveries.filter(
    (order) => order.status !== "COMPLETED" && order.status !== "CANCELLED",
  );
  const done = deliveries.filter((order) => order.status === "COMPLETED").slice(0, 5);

  function claim(order: Order) {
    if (!courierName.trim()) return;
    // Claiming a delivery must not move the kitchen status backwards.
    updateOrder(order.id, { courierName: courierName.trim() });
    setNotice(`${order.number} diambil oleh ${courierName.trim()}.`);
  }

  function deliver(order: Order) {
    updateOrder(order.id, {
      status: "COMPLETED",
      completedAt: new Date().toISOString(),
      paymentStatus: "PAID",
      paidAt: order.paymentStatus === "PAID" ? order.paidAt : new Date().toISOString(),
    });
    setNotice(`${order.number} ditandai terkirim${order.paymentStatus === "PAID" ? "" : " dan COD diterima"}.`);
  }

  return (
    <div className="mx-auto max-w-[900px] px-4 py-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">Tugas kurir</h1>
        <span className="rounded-full border bg-white px-3 py-1.5 text-xs">{active.length} aktif</span>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          Tanpa pelacakan GPS
        </span>
      </div>
      <p className="mt-1 text-sm text-stone-600">
        Demo penugasan sederhana: kurir mengambil tugas lalu menandai terkirim. Tidak ada aplikasi kurir native,
        peta, atau bukti foto.
      </p>
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
        Prototipe lokal: tugas dan status pengiriman hanya ada di browser ini, tidak diperbarui di API/database.
        Jangan gunakan untuk pelacakan atau konfirmasi pengiriman nyata.
      </div>

      <label className="mt-4 block max-w-xs text-sm">
        Nama kurir
        <input
          value={courierName}
          onChange={(event) => setCourierName(event.target.value)}
          className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
        />
      </label>
      {notice && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}

      <div className="mt-4 space-y-2">
        {active.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-stone-500">
            Tidak ada pengiriman aktif. Buat pesanan di halaman Antar.
          </div>
        ) : (
          active.map((order) => (
            <article key={order.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold">{order.number}</div>
                  <div className="text-xs text-stone-500">
                    {order.customerName} · {order.phone ?? "tanpa telepon"} · {order.zoneName} · ETA{" "}
                    {order.etaMinutes ?? "—"} menit
                  </div>
                  <div className="mt-1 text-sm text-stone-700">{order.address}</div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-semibold">{formatIDR(order.total)}</div>
                  <div className={order.paymentStatus === "PAID" ? "text-emerald-700" : "text-amber-700"}>
                    {order.paymentStatus === "PAID" ? "Lunas" : "COD — tagih saat antar"}
                  </div>
                  <div className="text-stone-500">{statusLabel(order.status)}</div>
                </div>
              </div>

              <ul className="mt-2 text-xs text-stone-600">
                {order.items.map((item, index) => (
                  <li key={`${item.productId}-${index}`}>
                    {item.qty}× {item.name} · {item.variantName}
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!order.courierName ? (
                  <button
                    onClick={() => claim(order)}
                    className="rounded-full bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Ambil tugas
                  </button>
                ) : (
                  <>
                    <span className="rounded-full border bg-stone-50 px-3 py-1.5 text-xs">
                      Kurir: {order.courierName}
                    </span>
                    <button
                      onClick={() => deliver(order)}
                      className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                    >
                      Tandai terkirim
                    </button>
                  </>
                )}
                <span className="text-[11px] text-stone-500">
                  Ongkir {formatIDR(order.deliveryFee)} · status diperbarui di perangkat ini
                </span>
              </div>
            </article>
          ))
        )}
      </div>

      {done.length > 0 && (
        <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Terakhir selesai</h2>
          <div className="mt-2 space-y-1 text-xs text-stone-600">
            {done.map((order) => (
              <div key={order.id} className="flex justify-between gap-2 border-t border-stone-100 py-1 first:border-0">
                <span>
                  {order.number} · {order.customerName} · {order.courierName ?? "kurir"}
                </span>
                <span>{formatIDR(order.total)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
