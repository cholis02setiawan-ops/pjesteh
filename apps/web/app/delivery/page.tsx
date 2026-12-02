"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { products as defaultProducts, zones, type Product } from "@/lib/data";
import { loadProducts } from "@/lib/store";
import { formatIDR } from "@/lib/money";
import { createOrder, loadOrders, statusLabel, subscribeOrders, type Order } from "@/lib/orders";

const ETAS = [12, 18, 32];
const DISTANCES = [2.1, 5.4, 9.8];

export default function Delivery() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("Jl. Galuh Mas Raya No. 12, Karawang");
  const [zoneIndex, setZoneIndex] = useState(1);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<"COD" | "TRANSFER">("COD");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => {
      setProducts(loadProducts());
      setOrders(loadOrders());
    };
    sync();
    const unsubscribe = subscribeOrders(sync);
    window.addEventListener("tehkita:products", sync);
    return () => {
      unsubscribe();
      window.removeEventListener("tehkita:products", sync);
    };
  }, []);

  const zone = zones[zoneIndex];
  const distance = DISTANCES[zoneIndex];
  const eta = ETAS[zoneIndex];
  const deliveryFee =
    zoneIndex === 0 ? zone.fee : zone.fee + Math.round((distance - 3) * zone.perKm);

  const selected = products
    .map((product) => ({ product, qty: quantities[product.id] ?? 0 }))
    .filter((line) => line.qty > 0);
  const subtotal = selected.reduce((sum, line) => sum + line.product.price * line.qty, 0);
  const tax = Math.round(subtotal * 0.1);
  const total = subtotal + tax + deliveryFee;
  const maxDurability = selected.length
    ? Math.min(...selected.map((line) => line.product.durability_minutes))
    : Infinity;
  const blocked = eta > maxDurability;

  const activeDeliveries = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.channel === "DELIVERY" && order.status !== "COMPLETED" && order.status !== "CANCELLED",
      ),
    [orders],
  );

  function changeQty(productId: string, delta: number) {
    setQuantities((current) => {
      const next = Math.max(0, (current[productId] ?? 0) + delta);
      return { ...current, [productId]: next };
    });
  }

  function submit() {
    if (selected.length === 0) {
      setError("Pilih minimal satu produk.");
      return;
    }
    if (!name.trim() || !phone.trim() || !address.trim()) {
      setError("Nama, telepon, dan alamat wajib diisi.");
      return;
    }
    if (blocked) {
      setError(`ETA ${eta} menit melebihi daya tahan produk ${maxDurability} menit.`);
      return;
    }
    const order = createOrder({
      channel: "DELIVERY",
      outletCode: "KRW01",
      customerName: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      zoneName: zone.name,
      etaMinutes: eta,
      deliveryFee,
      note: payment === "COD" ? "COD — bayar saat diterima" : "Transfer simulasi",
      items: selected.map((line) => ({
        productId: line.product.id,
        name: line.product.name,
        variantId: "v_reguler",
        variantName: "Reguler",
        qty: line.qty,
        unitPrice: line.product.price,
        modifiers: [],
      })),
      paymentMethod: payment === "TRANSFER" ? "TRANSFER" : "CASH",
      paid: payment === "TRANSFER",
      status: "CONFIRMED",
    });
    setOrders(loadOrders());
    setNotice(
      `Pesanan antar ${order.number} dibuat. ${payment === "COD" ? "Pembayaran COD ditagih kurir (simulasi)." : "Transfer dianggap lunas (simulasi)."}`,
    );
    setQuantities({});
    setName("");
    setPhone("");
    setError("");
  }

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">Pesanan antar</h1>
        <span className="rounded-full border bg-white px-3 py-1.5 text-xs">
          {activeDeliveries.length} pengiriman aktif
        </span>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          Tarif & kurir disimulasikan
        </span>
      </div>
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
        Prototipe lokal: pesanan antar hanya tersimpan di browser ini dan tidak masuk ke API/database. Transfer dan
        COD di halaman ini bukan konfirmasi pembayaran resmi.
      </div>
      <p className="mt-1 text-sm text-stone-600">
        Tarif memakai zona tetap dari data demo, bukan perhitungan rute sungguhan. ETA dipakai sebagai penjaga
        daya tahan minuman.
      </p>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Alamat & zona</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Nama penerima
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Telepon
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <label className="mt-3 block text-sm">
            Alamat
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
            />
          </label>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {zones.map((option, index) => (
              <button
                key={option.id}
                onClick={() => setZoneIndex(index)}
                className={`rounded-xl border p-3 text-left ${
                  zoneIndex === index ? "border-teal-700 bg-teal-50" : "border-stone-200 bg-white"
                }`}
              >
                <div className="h-2 rounded-full" style={{ background: option.color }} />
                <div className="mt-1 text-xs font-semibold">{option.name}</div>
                <div className="text-xs text-stone-500">
                  {formatIDR(option.fee)}
                  {option.perKm ? ` + ${formatIDR(option.perKm)}/km` : ""}
                </div>
              </button>
            ))}
          </div>

          <div
            className={`mt-3 rounded-xl border p-3 text-sm ${
              blocked ? "border-red-200 bg-red-50" : "border-stone-200 bg-stone-50"
            }`}
          >
            <div>
              Jarak demo <b>{distance} km</b> · ETA <b>{eta} menit</b> · Ongkir{" "}
              <b>{formatIDR(deliveryFee)}</b>
            </div>
            <div className={`text-xs ${blocked ? "text-red-700" : "text-stone-600"}`}>
              Daya tahan produk terpilih: {maxDurability === Infinity ? "—" : `${maxDurability} menit`}.{" "}
              {blocked ? "ETA melebihi batas — kurangi zona atau pilih produk tahan lama." : "Masih layak kirim."}
            </div>
          </div>

          <h2 className="mt-4 text-sm font-semibold">Pilih produk</h2>
          <div className="mt-2 max-h-64 space-y-1.5 overflow-auto pr-1">
            {(products.length > 0 ? products : defaultProducts).map((product) => (
              <div
                key={product.id}
                className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium leading-tight">{product.name}</div>
                  <div className="text-xs text-stone-500">
                    {formatIDR(product.price)} · tahan {product.durability_minutes} menit
                  </div>
                </div>
                <button
                  onClick={() => changeQty(product.id, -1)}
                  className="h-7 w-7 rounded-full border"
                  aria-label={`Kurangi ${product.name}`}
                >
                  −
                </button>
                <span className="w-6 text-center">{quantities[product.id] ?? 0}</span>
                <button
                  onClick={() => changeQty(product.id, 1)}
                  className="h-7 w-7 rounded-full border"
                  aria-label={`Tambah ${product.name}`}
                >
                  +
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Ringkasan</h2>
            <div className="mt-2 space-y-1 text-sm">
              {selected.length === 0 ? (
                <p className="rounded-xl border border-dashed p-4 text-center text-xs text-stone-500">
                  Belum ada produk dipilih.
                </p>
              ) : (
                selected.map((line) => (
                  <div key={line.product.id} className="flex justify-between text-xs">
                    <span>
                      {line.qty}× {line.product.name}
                    </span>
                    <span>{formatIDR(line.product.price * line.qty)}</span>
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
              <div className="flex justify-between">
                <span className="text-stone-500">Ongkir</span>
                <span>{formatIDR(deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-base font-bold">
                <span>Total</span>
                <span>{formatIDR(total)}</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => setPayment("COD")}
                className={`rounded-full border py-2 text-xs font-semibold ${
                  payment === "COD" ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200"
                }`}
              >
                COD
              </button>
              <button
                onClick={() => setPayment("TRANSFER")}
                className={`rounded-full border py-2 text-xs font-semibold ${
                  payment === "TRANSFER" ? "border-teal-700 bg-teal-700 text-white" : "border-stone-200"
                }`}
              >
                Transfer (simulasi)
              </button>
            </div>

            <button
              onClick={submit}
              className="mt-2 w-full rounded-full bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Buat pesanan antar
            </button>
            {notice && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}
            {error && <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
            <p className="mt-2 text-[11px] leading-4 text-stone-500">
              Tidak ada peta, geocoding, atau penugasan kurir otomatis. Buka halaman Kurir untuk memproses.
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Pengiriman aktif</h2>
              <Link href="/courier" className="text-xs font-medium text-teal-700 hover:underline">
                Halaman kurir →
              </Link>
            </div>
            <div className="mt-2 space-y-2">
              {activeDeliveries.length === 0 ? (
                <p className="rounded-xl border border-dashed p-4 text-center text-xs text-stone-500">
                  Belum ada pengiriman aktif.
                </p>
              ) : (
                activeDeliveries.map((order) => (
                  <div key={order.id} className="rounded-xl border border-stone-200 p-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">{order.number}</span>
                      <span className="text-stone-500">{statusLabel(order.status)}</span>
                    </div>
                    <div className="mt-1 text-stone-600">{order.address}</div>
                    <div className="mt-1 flex flex-wrap justify-between gap-2">
                      <span>
                        {order.zoneName} · {formatIDR(order.total)} ·{" "}
                        {order.paymentStatus === "PAID" ? "Lunas" : "COD"}
                      </span>
                      <span className="text-stone-500">{order.courierName ?? "Belum ada kurir"}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
