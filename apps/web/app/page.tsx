"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ApiError,
  apiRequest,
  DEFAULT_OUTLET_CODE,
  getApiSession,
  TENANT_SLUG,
  toWebProduct,
  type ApiOrder,
  type ApiProduct,
  type ApiReport,
} from "@/lib/api";
import type { Product } from "@/lib/data";
import { formatIDR } from "@/lib/money";
import { ProductImage } from "@/lib/ProductImage";

type Outlet = { code: string; name: string; address: string; phone?: string | null };
type Health = { status: string; database: string };

export default function Home() {
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [report, setReport] = useState<ApiReport | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const session = getApiSession();
      setSignedIn(Boolean(session));
      try {
        const [apiHealth, apiOutlets] = await Promise.all([
          apiRequest<Health>("health"),
          apiRequest<Outlet[]>(`catalog/outlets?tenantSlug=${encodeURIComponent(TENANT_SLUG)}`),
        ]);
        if (!active) return;
        setHealth(apiHealth);
        setOutlets(apiOutlets);
        const outletCode = apiOutlets[0]?.code;
        if (outletCode) {
          const operationalOutletCode = session?.user.outlet ?? outletCode;
          const apiProducts = await apiRequest<ApiProduct[]>(
            `catalog/products?outletCode=${encodeURIComponent(outletCode)}&tenantSlug=${encodeURIComponent(TENANT_SLUG)}`,
          );
          if (active) setProducts(apiProducts.map(toWebProduct));

          if (session) {
            const apiOrders = await apiRequest<ApiOrder[]>(
              `orders?outletCode=${encodeURIComponent(operationalOutletCode)}`,
              { authenticated: true },
            );
            if (active) setOrders(apiOrders);
            try {
              const sales = await apiRequest<ApiReport>(
                `reports/sales?outletCode=${encodeURIComponent(operationalOutletCode)}`,
                { authenticated: true },
              );
              if (active) setReport(sales);
            } catch {
              // Cashier/barista roles can see orders but don't have finance access.
            }
          }
        }
        setError("");
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof ApiError
            ? cause.message
            : "Backend belum terhubung. Jalankan API dan PostgreSQL, lalu muat ulang halaman.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const awaitingPayment = orders.filter((order) => order.status === "WAITING_PAYMENT").length;
  const kitchenQueue = orders.filter((order) => ["CONFIRMED", "PREPARING", "READY"].includes(order.status)).length;
  const primaryOutletCode = outlets[0]?.code ?? DEFAULT_OUTLET_CODE;

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="grid items-stretch gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="relative flex flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-br from-teal-800 to-teal-600 p-6 text-white sm:p-8">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-3 py-1 text-[11px] tracking-widest">
              {health?.database === "up" ? "API + DATABASE AKTIF" : "MENUNGGU KONEKSI"}
            </div>
            <h1 className="mt-4 text-2xl font-bold leading-tight tracking-tight sm:text-[36px]">
              Dari pesanan meja
              <br />
              sampai dapur dan laporan
            </h1>
            <p className="mt-3 max-w-[560px] text-sm leading-6 text-teal-50 sm:text-[15px]">
              Menu dan transaksi dibaca dari API. Pesanan QR masuk database, pembayaran dicatat kasir, lalu
              antrean dapur dan laporan menggunakan data yang sama.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href={`/m/${encodeURIComponent(primaryOutletCode)}/M03`} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-teal-800 hover:bg-stone-50">
                Buka menu QR →
              </Link>
              <Link href="/pos" className="rounded-full bg-amber-400 px-5 py-2.5 text-sm font-semibold text-stone-900 hover:bg-amber-300">
                Buka POS kasir
              </Link>
            </div>
          </div>

          <div className="relative mt-6 grid grid-cols-3 gap-3">
            {[
              { value: String(awaitingPayment), label: "Menunggu bayar" },
              { value: String(kitchenQueue), label: "Antrean dapur" },
              { value: report ? formatIDR(report.grossRevenue) : "—", label: "Omzet terbayar" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur">
                <div className="text-base font-bold sm:text-lg">{stat.value}</div>
                <div className="text-xs leading-tight text-teal-50">{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[24px] border border-stone-200 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-stone-900">Alur penggunaan</h2>
            <span className={`rounded-full px-2 py-1 text-xs ${health?.database === "up" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
              {loading ? "Memeriksa…" : health?.database === "up" ? "Database tersambung" : "Database offline"}
            </span>
          </div>
          <ol className="mt-4 space-y-2 text-sm">
            {[
              { n: 1, title: "Pesan dari QR meja", desc: "Menu, harga, dan varian dibaca dari katalog server.", href: `/m/${encodeURIComponent(primaryOutletCode)}/M03` },
              { n: 2, title: "Catat pembayaran", desc: "Staf login, buka shift, lalu konfirmasi pembayaran.", href: "/pos" },
              { n: 3, title: "Proses pesanan", desc: "Barista memajukan status order melalui API.", href: "/kds" },
              { n: 4, title: "Lihat laporan", desc: "Ringkasan transaksi berasal dari PostgreSQL.", href: "/admin" },
            ].map((step) => (
              <li key={step.n}>
                <Link href={step.href} className="flex items-start gap-3 rounded-xl border border-stone-200 p-3 transition hover:border-teal-300 hover:bg-teal-50/40">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">{step.n}</span>
                  <span>
                    <span className="block font-medium text-stone-900">{step.title}</span>
                    <span className="block text-xs text-stone-500">{step.desc}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {!signedIn && (
            <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              Login staf untuk melihat antrean dan laporan internal. Menu QR tetap bisa dibuka tanpa login.
            </p>
          )}
          {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        </section>
      </div>

      <div className="mt-6 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Outlet aktif</h2>
      </div>
      {outlets.length === 0 && !loading ? (
        <p className="mt-3 rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-stone-500">
          Katalog outlet belum tersedia. Periksa migrasi database dan jalankan seed.
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {outlets.map((outlet) => (
            <div key={outlet.code} className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-white">{outlet.code.slice(0, 3)}</div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{outlet.name}</div>
                <div className="text-xs text-stone-500">{outlet.address}</div>
              </div>
              <Link href={`/m/${outlet.code}/M03`} className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs text-teal-800">
                Menu QR
              </Link>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <h2 className="font-semibold">Menu dari katalog server</h2>
        <Link href={`/m/${encodeURIComponent(primaryOutletCode)}/M03`} className="text-sm font-medium text-teal-700 hover:underline">Lihat semua →</Link>
      </div>
      {products.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-stone-500">
          {loading ? "Memuat katalog…" : "Belum ada produk aktif pada katalog."}
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {products.slice(0, 4).map((product) => (
            <article key={product.id} className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3">
              <ProductImage src={product.image} emoji={product.image} alt={product.name} className="h-14 w-14 shrink-0" />
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold">{product.name}</h3>
                <p className="text-xs text-stone-500">{product.category} · {product.sku}</p>
                <p className="mt-1 text-sm font-bold">{formatIDR(product.price)}</p>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Cakupan integrasi dan batasan</h2>
        <div className="mt-2 grid gap-3 text-xs leading-5 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <b>Terhubung ke API + PostgreSQL</b>
            <p>Katalog QR, pembuatan order, login staf, pembayaran, shift kas, KDS, dan laporan penjualan.</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <b>Belum terhubung / simulasi</b>
            <p>Reservasi/DP, manajemen kurir dan GPS, gateway QRIS, notifikasi, stok, serta jurnal akuntansi penuh.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
