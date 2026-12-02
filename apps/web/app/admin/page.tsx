"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { chartOfAccounts } from "@/lib/data";
import type { DepositPolicy, Outlet, Product } from "@/lib/data";
import { formatIDR } from "@/lib/money";
import { clearApiSession, getApiSession } from "@/lib/api";
import {
  apiRequest,
  DEFAULT_OUTLET_CODE,
  type ApiOrder,
  type ApiProduct,
  type ApiReport,
  type ApiShift,
  TENANT_SLUG,
  toWebOrder,
  toWebProduct,
} from "@/lib/api";
import { loadPolicies, resetPolicies, savePolicies } from "@/lib/store";
import type { Order } from "@/lib/orders";
import {
  loadReservations,
  type Reservation,
} from "@/lib/reservations";
import {
  expectedCash,
  type Shift,
} from "@/lib/shift";
import {
  accountTotals,
  buildDepositJournal,
  buildSalesJournal,
  buildShiftJournal,
  summarizeSales,
} from "@/lib/reports";
import { ProductImage } from "@/lib/ProductImage";
import { ImageEditor } from "@/components/ImageEditor";

const TABS = ["Laporan", "Jurnal", "Menu", "Outlet", "Kebijakan DP", "Shift", "Pengaturan"] as const;
type Tab = (typeof TABS)[number];

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function Admin() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<Tab>("Laporan");
  const [logged, setLogged] = useState(false);
  const [user, setUser] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [assignedOutletCode, setAssignedOutletCode] = useState<string | null>(null);
  const [selectedOutletCode, setSelectedOutletCode] = useState(DEFAULT_OUTLET_CODE);
  const [products, setProducts] = useState<Product[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [policies, setPolicies] = useState<DepositPolicy[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [apiReport, setApiReport] = useState<ApiReport | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newProduct, setNewProduct] = useState<Partial<Product>>({
    name: "",
    price: 8000,
    category: "Es Teh",
    sku: "",
    image: "🍃",
    durability_minutes: 90,
    is_active: true,
    type: "BEVERAGE",
  });
  const [showImageEditor, setShowImageEditor] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const [newOutlet, setNewOutlet] = useState<Partial<Outlet>>({ code: "", name: "", addr: "" });
  const currentOutletCode = () => getApiSession()?.user.outlet ?? selectedOutletCode;

  useEffect(() => {
    const syncAuth = () => {
      const session = getApiSession();
      setLogged(Boolean(session));
      setUser(session?.user.fullName ?? null);
      setRole(session?.user.role ?? null);
      setExpiresAt(session?.expiresAt ?? null);
      setAssignedOutletCode(session?.user.outlet ?? null);
    };
    let active = true;
    const syncData = async () => {
      setDataLoading(true);
      setPolicies(loadPolicies());
      setReservations(loadReservations());
      const session = getApiSession();
      if (!session) {
        setProducts([]);
        setOutlets([]);
        setOrders([]);
        setShifts([]);
        setApiReport(null);
        setDataLoading(false);
        setMounted(true);
        return;
      }
      const mayManageCatalog = ["OWNER", "ADMIN", "SUPERVISOR"].includes(session.user.role);
      const mayReadShifts = ["OWNER", "ADMIN", "SUPERVISOR", "CASHIER"].includes(session.user.role);
      try {
        const apiOutlets = await apiRequest<{ code: string; name: string; address: string }[]>(
          `catalog/outlets?tenantSlug=${encodeURIComponent(TENANT_SLUG)}`,
        );
        if (!active) return;
        const outletCodes = apiOutlets.map((outlet) => outlet.code);
        const outletCode =
          session.user.outlet ??
          (outletCodes.includes(selectedOutletCode)
            ? selectedOutletCode
            : outletCodes[0] ?? DEFAULT_OUTLET_CODE);
        setOutlets(apiOutlets.map((outlet) => ({ code: outlet.code, name: outlet.name, addr: outlet.address })));
        if (outletCode !== selectedOutletCode) setSelectedOutletCode(outletCode);
        if (apiOutlets.length === 0) {
          setProducts([]);
          setOrders([]);
          setShifts([]);
          setApiReport(null);
          setError("Belum ada outlet aktif pada tenant ini.");
          return;
        }
        const [apiProducts, apiOrders, apiShifts] = await Promise.all([
          apiRequest<ApiProduct[]>(
            mayManageCatalog
              ? `catalog/manage/products?outletCode=${encodeURIComponent(outletCode)}`
              : `catalog/products?outletCode=${encodeURIComponent(outletCode)}&tenantSlug=${TENANT_SLUG}`,
            { authenticated: mayManageCatalog },
          ),
          apiRequest<ApiOrder[]>(`orders?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true }),
          mayReadShifts
            ? apiRequest<ApiShift[]>(`shifts?outletCode=${encodeURIComponent(outletCode)}`, { authenticated: true })
            : Promise.resolve([] as ApiShift[]),
        ]);
        if (!active) return;
        setProducts(apiProducts.map(toWebProduct));
        setOrders(apiOrders.map(toWebOrder));
        setShifts(apiShifts.map((shift) => ({
          ...shift,
          status: shift.status === "OPEN" ? "OPEN" : "CLOSED",
        })));
        setError("");
        try {
          const sales = await apiRequest<ApiReport>(
            `reports/sales?outletCode=${encodeURIComponent(outletCode)}`,
            { authenticated: true },
          );
          if (active) {
            setApiReport(sales);
            setReportError("");
          }
        } catch (cause) {
          if (active) {
            setApiReport(null);
            setReportError(cause instanceof Error ? cause.message : "Gagal mengambil laporan dari API.");
          }
        }
      } catch (cause) {
        if (active) {
          setApiReport(null);
          setError(cause instanceof Error ? cause.message : "Gagal mengambil data dari API.");
        }
      } finally {
        if (active) {
          setDataLoading(false);
          setMounted(true);
        }
      }
    };
    syncAuth();
    void syncData();
    const timer = window.setInterval(() => void syncData(), 10_000);
    window.addEventListener("tehkita:api-auth", syncAuth);
    window.addEventListener("storage", syncAuth);
    window.addEventListener("focus", syncAuth);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("tehkita:api-auth", syncAuth);
      window.removeEventListener("storage", syncAuth);
      window.removeEventListener("focus", syncAuth);
    };
  }, [selectedOutletCode]);

  const localSummary = useMemo(() => summarizeSales(orders), [orders]);
  const summary = useMemo(() => {
    if (!apiReport) return localSummary;
    const delivery = apiReport.byChannel.DELIVERY ?? { count: 0, revenue: 0 };
    const web = apiReport.byChannel.WEB ?? { count: 0, revenue: 0 };
    return {
      ...localSummary,
      ...apiReport,
      byChannel: {
        QR: apiReport.byChannel.QR ?? { count: 0, revenue: 0 },
        POS: apiReport.byChannel.POS ?? { count: 0, revenue: 0 },
        DELIVERY: {
          count: delivery.count + web.count,
          revenue: delivery.revenue + web.revenue,
        },
      },
    };
  }, [apiReport, localSummary]);
  const journalEntries = useMemo(
    () =>
      [
        ...buildSalesJournal(orders),
        ...buildDepositJournal(reservations),
        ...shifts.flatMap((shift) => buildShiftJournal(shift)),
      ].sort((a, b) => b.date.localeCompare(a.date)),
    [orders, reservations, shifts],
  );
  const totals = useMemo(() => accountTotals(journalEntries), [journalEntries]);
  const canManageCatalog = role === "OWNER" || role === "ADMIN" || role === "SUPERVISOR";
  const canManageOutlets = role === "OWNER" || role === "ADMIN";

  function flash(message: string) {
    setMsg(message);
    setError("");
    window.setTimeout(() => setMsg(""), 2500);
  }

  function fail(message: string) {
    setError(message);
    setMsg("");
  }

  async function addProduct() {
    if (!canManageCatalog) return fail("Role ini tidak diizinkan mengelola katalog.");
    if (!newProduct.name?.trim() || !newProduct.sku?.trim() || Number(newProduct.price) <= 0) {
      return fail("Nama, SKU, dan harga di atas Rp0 wajib diisi.");
    }
    try {
      const created = await apiRequest<ApiProduct>("catalog/products", {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({
          outletCode: currentOutletCode(),
          sku: newProduct.sku.trim(),
          name: newProduct.name.trim(),
          price: Number(newProduct.price),
          category: newProduct.category || "Es Teh",
          imageUrl: newProduct.image || null,
          durabilityMinutes: Number(newProduct.durability_minutes) || 90,
          isActive: true,
          type: newProduct.type ?? "BEVERAGE",
        }),
      });
      setProducts((current) => [...current, toWebProduct(created)]);
      flash("Produk tersimpan di database dan tampil di katalog.");
      setNewProduct({
        name: "",
        price: 8000,
        category: "Es Teh",
        sku: "",
        image: "🍃",
        durability_minutes: 90,
        is_active: true,
        type: "BEVERAGE",
      });
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menambahkan produk.");
    }
  }

  async function saveProduct() {
    if (!editingProduct) return;
    if (!canManageCatalog) return fail("Role ini tidak diizinkan mengelola katalog.");
    if (!editingProduct.name.trim() || !editingProduct.sku.trim() || editingProduct.price <= 0) {
      return fail("Nama, SKU, dan harga di atas Rp0 wajib diisi.");
    }
    try {
      const updated = await apiRequest<ApiProduct>(`catalog/products/${editingProduct.id}`, {
        method: "PATCH",
        authenticated: true,
        body: JSON.stringify({
          outletCode: currentOutletCode(),
          sku: editingProduct.sku,
          name: editingProduct.name,
          category: editingProduct.category,
          type: editingProduct.type,
          price: editingProduct.price,
          imageUrl: editingProduct.image || null,
          durabilityMinutes: editingProduct.durability_minutes,
          isActive: editingProduct.is_active,
          variants: editingProduct.variants,
        }),
      });
      setProducts((current) => current.map((product) => product.id === editingProduct.id ? toWebProduct(updated) : product));
      setEditingProduct(null);
      setShowImageEditor(false);
      flash("Perubahan produk tersimpan di database.");
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menyimpan produk.");
    }
  }

  async function removeProduct(id: string) {
    if (!canManageCatalog) return fail("Role ini tidak diizinkan mengelola katalog.");
    if (!confirm("Hapus produk ini?")) return;
    try {
      await apiRequest(`catalog/products/${id}?outletCode=${encodeURIComponent(currentOutletCode())}`, {
        method: "DELETE",
        authenticated: true,
      });
      setProducts((current) => current.filter((product) => product.id !== id));
      flash("Produk dinonaktifkan di database.");
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menghapus produk.");
    }
  }

  async function saveOutlet() {
    if (!editingOutlet) return;
    if (!canManageOutlets) return fail("Hanya OWNER atau ADMIN yang dapat mengelola outlet.");
    try {
      const updated = await apiRequest<{ code: string; name: string; address: string }>(
        `catalog/outlets/${encodeURIComponent(editingOutlet.code)}`,
        {
          method: "PATCH",
          authenticated: true,
          body: JSON.stringify({
            name: editingOutlet.name,
            address: editingOutlet.addr,
          }),
        },
      );
      setOutlets((current) => current.map((outlet) =>
        outlet.code === updated.code ? { code: updated.code, name: updated.name, addr: updated.address } : outlet,
      ));
      setEditingOutlet(null);
      flash("Outlet diperbarui di database.");
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menyimpan outlet.");
    }
  }

  async function addOutlet() {
    if (!canManageOutlets) return fail("Hanya OWNER atau ADMIN yang dapat mengelola outlet.");
    if (!newOutlet.code || !newOutlet.name || !newOutlet.addr?.trim()) {
      return fail("Kode, nama, dan alamat outlet wajib diisi.");
    }
    try {
      const created = await apiRequest<{ code: string; name: string; address: string }>("catalog/outlets", {
        method: "POST",
        authenticated: true,
        body: JSON.stringify({
          code: newOutlet.code,
          name: newOutlet.name,
            address: newOutlet.addr,
        }),
      });
      setOutlets((current) => [...current, { code: created.code, name: created.name, addr: created.address }]);
      setNewOutlet({ code: "", name: "", addr: "" });
      flash("Outlet ditambahkan ke database.");
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menambahkan outlet.");
    }
  }

  async function removeOutlet(code: string) {
    if (!canManageOutlets) return fail("Hanya OWNER atau ADMIN yang dapat mengelola outlet.");
    if (!confirm(`Nonaktifkan outlet ${code}? Produk dan riwayat transaksi tetap dipertahankan.`)) return;
    try {
      await apiRequest(`catalog/outlets/${encodeURIComponent(code)}`, {
        method: "DELETE",
        authenticated: true,
      });
      setOutlets((current) => current.filter((outlet) => outlet.code !== code));
      flash("Outlet dinonaktifkan di database.");
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "Gagal menonaktifkan outlet.");
    }
  }

  function exportCsv() {
    const header = "nomor,tanggal,kanal,status,pembayaran,subtotal,pajak,ongkir,total";
    const rows = orders.map((order) =>
      [
        order.number,
        order.createdAt,
        order.channel,
        order.status,
        order.paymentStatus,
        order.subtotal,
        order.tax,
        order.deliveryFee,
        order.total,
      ].join(","),
    );
    downloadFile(`tehkita-pesanan-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows].join("\n"), "text/csv");
  }

  function exportJson() {
    downloadFile(
      `tehkita-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        { products, outlets, policies, orders, reservations, shifts, exportedAt: new Date().toISOString(), version: 2 },
        null,
        2,
      ),
      "application/json",
    );
  }

  if (!mounted) {
    return <div className="mx-auto max-w-[560px] px-4 py-10 text-sm text-stone-500">Memuat admin…</div>;
  }

  if (!logged) {
    return (
      <div className="mx-auto max-w-[560px] px-4 py-10">
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center">
          <div className="text-2xl">🔒</div>
          <div className="text-lg font-bold">Login API diperlukan</div>
          <p className="mt-2 text-sm text-stone-600">
            Laporan, katalog, outlet, dan shift dibaca atau diubah melalui API dengan pemeriksaan role server-side.
          </p>
          <a
            href="/login"
            className="mt-4 inline-block w-full rounded-full bg-stone-900 py-2.5 text-sm font-semibold text-white"
          >
            Login staf →
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">Panel Admin</h1>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
          Login sebagai {user}
        </span>
        <span className="rounded-full bg-stone-900 px-3 py-1.5 text-xs text-white">API + PostgreSQL</span>
        {expiresAt && (
          <span className="rounded-full border bg-white px-3 py-1.5 text-xs text-stone-600">
            Sesi sampai {new Date(expiresAt).toLocaleTimeString("id-ID")}
          </span>
        )}
        <button
          onClick={() => {
            clearApiSession();
            router.push("/login");
            router.refresh();
          }}
          className="ml-auto rounded-full border bg-white px-3 py-1.5 text-xs hover:bg-stone-50"
        >
          Logout
        </button>
      </div>

      <div className="mt-3 flex gap-1.5 overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item}
            onClick={() => setTab(item)}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium ${
              tab === item ? "border-teal-700 bg-teal-700 text-white" : "border-stone-200 bg-white hover:bg-stone-50"
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      {outlets.length > 0 && (
        <label className="mt-3 flex w-fit items-center gap-2 text-xs font-medium text-stone-600">
          Outlet aktif
          <select
            value={selectedOutletCode}
            disabled={Boolean(assignedOutletCode || editingProduct)}
            onChange={(event) => setSelectedOutletCode(event.target.value)}
            className="max-w-[min(70vw,18rem)] rounded-full border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 disabled:bg-stone-100"
          >
            {outlets.map((outlet) => (
              <option key={outlet.code} value={outlet.code}>
                {outlet.name} · {outlet.code}
              </option>
            ))}
          </select>
        </label>
      )}

      {msg && <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</div>}
      {error && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">⚠ {error}</div>}
      {dataLoading && <div className="mt-3 text-sm text-stone-500">Memuat data dari API…</div>}

      {tab === "Laporan" && (
        <div className="mt-4 space-y-3">
          {reportError ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              Laporan tidak dapat ditampilkan dari API: {reportError}
            </div>
          ) : !apiReport ? (
            <div className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-stone-500">
              {dataLoading ? "Menunggu laporan dari server…" : "Belum ada ringkasan laporan dari API."}
            </div>
          ) : (
          <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Omzet (subtotal)", value: formatIDR(summary.grossRevenue) },
              { label: "Transaksi lunas", value: String(summary.orderCount) },
              { label: "Rata-rata / transaksi", value: formatIDR(summary.averageTicket) },
              { label: "PBJT terkumpul", value: formatIDR(summary.tax) },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-stone-200 bg-white p-4">
                <div className="text-xs text-stone-500">{card.label}</div>
                <div className="mt-1 text-lg font-bold">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Per kanal</h2>
                <span className="text-xs text-stone-500">hanya pesanan lunas</span>
              </div>
              <div className="mt-2 space-y-1 text-sm">
                {(Object.keys(summary.byChannel) as (keyof typeof summary.byChannel)[]).map((channel) => (
                  <div key={channel} className="flex justify-between border-t border-stone-100 py-1.5 first:border-0">
                    <span>
                      {channel} <span className="text-xs text-stone-500">· {summary.byChannel[channel].count} transaksi</span>
                    </span>
                    <span className="font-medium">{formatIDR(summary.byChannel[channel].revenue)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5 text-xs">
                <span className="rounded-full border bg-stone-50 px-2 py-1">Tunai {formatIDR(summary.cashTotal)}</span>
                <span className="rounded-full border bg-stone-50 px-2 py-1">Non-tunai {formatIDR(summary.nonCashTotal)}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Produk terlaris</h2>
                <button onClick={exportCsv} className="rounded-full border px-3 py-1.5 text-xs hover:bg-stone-50">
                  Export CSV
                </button>
              </div>
              <div className="mt-2 space-y-1 text-sm">
                {summary.byProduct.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-4 text-center text-xs text-stone-500">
                    Belum ada penjualan lunas.
                  </p>
                ) : (
                  summary.byProduct.slice(0, 8).map((product) => (
                    <div key={product.name} className="flex justify-between border-t border-stone-100 py-1.5 first:border-0">
                      <span>
                        {product.name} <span className="text-xs text-stone-500">· {product.qty} item</span>
                      </span>
                      <span className="font-medium">{formatIDR(product.revenue)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Penjualan per hari</h2>
            <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {summary.byDay.length === 0 ? (
                <p className="rounded-xl border border-dashed p-4 text-center text-xs text-stone-500 sm:col-span-2 lg:col-span-3">
                  Belum ada data.
                </p>
              ) : (
                summary.byDay.map((day) => (
                  <div key={day.date} className="flex justify-between rounded-xl border border-stone-200 px-3 py-2">
                    <span>{day.date}</span>
                    <span className="font-medium">
                      {formatIDR(day.revenue)} <span className="text-xs text-stone-500">· {day.orders}</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs leading-5 text-stone-600">
            Angka di atas dihitung API dari transaksi lunas PostgreSQL. HPP, neraca, dan rekonsiliasi gateway
            belum tersedia karena biaya bahan dan settlement gateway belum diimplementasikan.
          </div>
          </>
          )}
        </div>
      )}

      {tab === "Jurnal" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
            Tampilan jurnal ini dihitung di browser dari pesanan dan shift API. Entri tidak disimpan atau diposting ke
            tabel akuntansi PostgreSQL, dan reservasi/DP di sini masih data lokal.
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Jurnal penjualan, DP, dan selisih kas</h2>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                {journalEntries.length} entri · debit = kredit
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {journalEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed p-6 text-center text-sm text-stone-500">
                  Belum ada jurnal. Selesaikan pembayaran di POS atau tandai DP lunas.
                </p>
              ) : (
                journalEntries.map((entry) => {
                  const debit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
                  const credit = entry.lines.reduce((sum, line) => sum + line.credit, 0);
                  return (
                    <div key={entry.id} className="overflow-hidden rounded-xl border border-stone-200">
                      <div className="flex flex-wrap justify-between gap-2 bg-stone-50 px-3 py-2 text-xs">
                        <span>
                          <b>{entry.id}</b> · {entry.date} · {entry.ref} · {entry.description}
                        </span>
                        <span className={debit === credit ? "text-emerald-700" : "text-red-700"}>
                          {debit === credit ? "SEIMBANG" : "TIDAK SEIMBANG"}
                        </span>
                      </div>
                      <div className="divide-y text-xs">
                        {entry.lines.map((line, index) => (
                          <div key={`${entry.id}-${index}`} className="grid grid-cols-[1.6fr_0.6fr_0.6fr] gap-2 px-3 py-1.5">
                            <span>{line.account}</span>
                            <span className="text-right">{line.debit ? formatIDR(line.debit) : "—"}</span>
                            <span className="text-right">{line.credit ? formatIDR(line.credit) : "—"}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Saldo per akun (dari jurnal di atas)</h2>
            <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {totals.map((total) => (
                <div key={total.account} className="flex justify-between rounded-xl border border-stone-200 px-3 py-2">
                  <span>{total.account}</span>
                  <span>
                    D {formatIDR(total.debit)} · K {formatIDR(total.credit)}
                  </span>
                </div>
              ))}
              {totals.length === 0 && <p className="text-stone-500">Belum ada saldo.</p>}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Bagan akun (COA)</h2>
            <div className="mt-2 grid gap-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {chartOfAccounts.map((account) => (
                <div key={account.code} className="flex justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                  <span>
                    <b>{account.code}</b> {account.name}
                  </span>
                  <span className="rounded-full border bg-white px-2 py-0.5 text-[10px]">{account.normal}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "Menu" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Tambah produk</h2>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-6">
              <input
                placeholder="Nama"
                value={newProduct.name}
                onChange={(event) => setNewProduct((current) => ({ ...current, name: event.target.value }))}
                className="rounded-full border px-3 py-2"
              />
              <input
                placeholder="SKU"
                value={newProduct.sku}
                onChange={(event) => setNewProduct((current) => ({ ...current, sku: event.target.value }))}
                className="rounded-full border px-3 py-2"
              />
              <input
                type="number"
                placeholder="Harga"
                value={newProduct.price}
                onChange={(event) => setNewProduct((current) => ({ ...current, price: Number(event.target.value) }))}
                className="rounded-full border px-3 py-2"
              />
              <input
                placeholder="Kategori"
                value={newProduct.category}
                onChange={(event) => setNewProduct((current) => ({ ...current, category: event.target.value }))}
                className="rounded-full border px-3 py-2"
              />
              <input
                placeholder="Emoji / URL gambar"
                value={newProduct.image}
                onChange={(event) => setNewProduct((current) => ({ ...current, image: event.target.value }))}
                className="rounded-full border px-3 py-2"
              />
              <button onClick={addProduct} className="rounded-full bg-teal-700 px-4 py-2 font-semibold text-white">
                + Tambah
              </button>
            </div>
            <ImageEditor value={newProduct.image} onChange={(value) => setNewProduct((current) => ({ ...current, image: value }))} />
          </div>

          <div className="grid gap-2">
            {products.map((product) => (
              <div key={product.id} className="rounded-2xl border border-stone-200 bg-white p-3">
                {editingProduct?.id === product.id ? (
                  <div className="space-y-2">
                    {showImageEditor && (
                      <ImageEditor value={editingProduct.image} onChange={(value) => setEditingProduct({ ...editingProduct, image: value })} />
                    )}
                    <div className="grid gap-2 text-sm sm:grid-cols-6">
                      <input
                        value={editingProduct.name}
                        onChange={(event) => setEditingProduct({ ...editingProduct, name: event.target.value })}
                        className="rounded-full border px-3 py-2"
                      />
                      <input
                        value={editingProduct.sku}
                        onChange={(event) => setEditingProduct({ ...editingProduct, sku: event.target.value })}
                        className="rounded-full border px-3 py-2"
                      />
                      <input
                        type="number"
                        value={editingProduct.price}
                        onChange={(event) => setEditingProduct({ ...editingProduct, price: Number(event.target.value) })}
                        className="rounded-full border px-3 py-2"
                      />
                      <input
                        value={editingProduct.category}
                        onChange={(event) => setEditingProduct({ ...editingProduct, category: event.target.value })}
                        className="rounded-full border px-3 py-2"
                      />
                      <input
                        value={editingProduct.image}
                        onChange={(event) => setEditingProduct({ ...editingProduct, image: event.target.value })}
                        className="rounded-full border px-3 py-2"
                      />
                      <button
                        onClick={() => setShowImageEditor((current) => !current)}
                        className="rounded-full border bg-white px-3 py-2"
                      >
                        {showImageEditor ? "Tutup gambar" : "Gambar…"}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={editingProduct.is_active}
                          onChange={(event) => setEditingProduct({ ...editingProduct, is_active: event.target.checked })}
                        />
                        Aktif
                      </label>
                      <input
                        type="number"
                        value={editingProduct.durability_minutes}
                        onChange={(event) =>
                          setEditingProduct({ ...editingProduct, durability_minutes: Number(event.target.value) })
                        }
                        className="w-28 rounded-full border px-3 py-1"
                        placeholder="Tahan menit"
                      />
                      <button onClick={saveProduct} className="rounded-full bg-teal-700 px-4 py-1.5 font-semibold text-white">
                        Simpan
                      </button>
                      <button
                        onClick={() => {
                          setEditingProduct(null);
                          setShowImageEditor(false);
                        }}
                        className="rounded-full border px-4 py-1.5"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <ProductImage src={product.image} emoji={product.image} alt={product.name} rounded="" className="h-12 w-12 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">
                        {product.name}{" "}
                        <span className="text-xs font-normal text-stone-500">
                          · {product.sku} · {product.category} · tahan {product.durability_minutes} menit
                        </span>
                      </div>
                      <div className="text-sm font-bold">
                        {formatIDR(product.price)}{" "}
                        <span
                          className={`ml-2 rounded-full border px-2 py-0.5 text-xs ${
                            product.is_active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {product.is_active ? "Tersedia" : "Nonaktif"}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => {
                          setShowImageEditor(false);
                          setEditingProduct(product);
                        }}
                        className="rounded-full border bg-white px-3 py-1.5 text-xs hover:bg-stone-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => removeProduct(product.id)}
                        className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            CRUD produk tersimpan ke PostgreSQL dan langsung mengubah katalog QR/POS. Stok bahan, resep/BOM, dan
            ketersediaan otomatis belum diimplementasikan.
          </div>
        </div>
      )}

      {tab === "Outlet" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
            Data outlet diambil dari API. Perubahan di bawah ini memperbarui outlet pada PostgreSQL.
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Tambah outlet</h2>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-4">
              <input
                placeholder="Kode (KRW03)"
                value={newOutlet.code}
                onChange={(event) => setNewOutlet((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
                className="rounded-full border px-3 py-2"
              />
              <input
                placeholder="Nama outlet"
                value={newOutlet.name}
                onChange={(event) => setNewOutlet((current) => ({ ...current, name: event.target.value }))}
                className="rounded-full border px-3 py-2 sm:col-span-2"
              />
              <button onClick={addOutlet} className="rounded-full bg-teal-700 px-4 py-2 font-semibold text-white">
                + Tambah
              </button>
              <input
                placeholder="Alamat"
                value={newOutlet.addr}
                onChange={(event) => setNewOutlet((current) => ({ ...current, addr: event.target.value }))}
                className="rounded-full border px-3 py-2 sm:col-span-4"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {outlets.map((outlet) => (
              <div key={outlet.code} className="rounded-2xl border border-stone-200 bg-white p-3">
                {editingOutlet?.code === outlet.code ? (
                  <div className="space-y-2 text-sm">
                    <input
                      value={editingOutlet.name}
                      onChange={(event) => setEditingOutlet({ ...editingOutlet, name: event.target.value })}
                      className="w-full rounded-full border px-3 py-2"
                    />
                    <input
                      value={editingOutlet.addr}
                      onChange={(event) => setEditingOutlet({ ...editingOutlet, addr: event.target.value })}
                      className="w-full rounded-full border px-3 py-2"
                    />
                    <div className="flex gap-2">
                      <button onClick={saveOutlet} className="flex-1 rounded-full bg-teal-700 py-2 text-white">
                        Simpan
                      </button>
                      <button onClick={() => setEditingOutlet(null)} className="flex-1 rounded-full border py-2">
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-white">
                      {outlet.code.slice(0, 3)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">
                        {outlet.name} <span className="text-xs font-normal text-stone-500">· {outlet.code}</span>
                      </div>
                      <div className="text-xs text-stone-500">{outlet.addr}</div>
                    </div>
                    <button onClick={() => setEditingOutlet(outlet)} className="rounded-full border bg-white px-3 py-1.5 text-xs">
                      Edit
                    </button>
                    <button
                      onClick={() => void removeOutlet(outlet.code)}
                      className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700"
                    >
                      Nonaktifkan
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "Kebijakan DP" && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {policies.map((policy) => (
              <div key={policy.id} className="rounded-xl border bg-white p-3 text-sm">
                <div className="font-semibold">{policy.name}</div>
                <div className="text-xs text-stone-500">{policy.scope}</div>
                <div className="mt-1 text-xs">
                  {policy.calc_method} · {formatIDR(policy.value)}
                  {policy.calc_method === "PER_PAX" ? "/orang" : ""} · prioritas {policy.priority}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {policy.cancellation_tiers.map((tier) => (
                    <span key={tier.hoursBefore} className="rounded-full border bg-stone-100 px-2 py-1 text-[11px]">
                      &gt; {tier.hoursBefore}j: {tier.refundPercent}%
                    </span>
                  ))}
                </div>
                <button
                  onClick={() => {
                    const value = prompt(`Nilai DP untuk ${policy.name} (Rp)`, String(policy.value));
                    if (value === null) return;
                    const next = policies.map((item) =>
                      item.id === policy.id ? { ...item, value: Number(value) || 0 } : item,
                    );
                    const result = savePolicies(next);
                    if (!result.ok) return fail(result.error ?? "Gagal menyimpan");
                    setPolicies(next);
                    flash("Kebijakan DP disimpan.");
                  }}
                  className="mt-2 w-full rounded-full border bg-white py-1.5 text-xs"
                >
                  Edit nilai
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                const name = prompt("Nama kebijakan baru");
                if (!name) return;
                const next = [
                  ...policies,
                  {
                    id: `pv_${Date.now().toString(36)}`,
                    name,
                    calc_method: "FLAT" as const,
                    value: 50_000,
                    min_party_size: 6,
                    scope: `Outlet ${currentOutletCode()}`,
                    payment_window_minutes: 60,
                    on_arrival: "DEDUCT" as const,
                    priority: 5,
                    cancellation_tiers: [],
                  },
                ];
                const result = savePolicies(next);
                if (!result.ok) return fail(result.error ?? "Gagal menyimpan");
                setPolicies(next);
                flash("Kebijakan ditambahkan.");
              }}
              className="rounded-full bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white"
            >
              + Tambah kebijakan
            </button>
            <button
              onClick={() => {
                if (!confirm("Reset kebijakan DP ke default?")) return;
                resetPolicies();
                setPolicies(loadPolicies());
                flash("Kebijakan DP direset.");
              }}
              className="rounded-full border bg-white px-4 py-2.5 text-sm"
            >
              Reset default
            </button>
          </div>
          <p className="text-xs text-amber-800">
            Kebijakan DP ini masih tersimpan di browser dan belum dibaca API/fitur reservasi server. Jangan gunakan
            nominalnya sebagai tagihan resmi.
          </p>
        </div>
      )}

      {tab === "Shift" && (
        <div className="mt-4 space-y-3">
          {shifts.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-stone-500">
              Belum ada shift. Buka shift dari halaman POS.
            </div>
          ) : (
            shifts.map((shift) => {
              const expected = shift.expectedCash ?? expectedCash(shift);
              return (
                <div key={shift.id} className="rounded-2xl border border-stone-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">
                        {shift.number} · {shift.staffName}
                      </div>
                      <div className="text-xs text-stone-500">
                        {new Date(shift.openedAt).toLocaleString("id-ID")}
                        {shift.closedAt ? ` → ${new Date(shift.closedAt).toLocaleString("id-ID")}` : ""}
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs ${
                        shift.status === "OPEN"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-stone-200 bg-stone-50 text-stone-600"
                      }`}
                    >
                      {shift.status}
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-xl border p-2">
                      Modal awal<div className="font-semibold">{formatIDR(shift.openingFloat)}</div>
                    </div>
                    <div className="rounded-xl border p-2">
                      Kas seharusnya<div className="font-semibold">{formatIDR(expected)}</div>
                    </div>
                    <div className="rounded-xl border p-2">
                      Kas fisik<div className="font-semibold">{shift.countedCash == null ? "—" : formatIDR(shift.countedCash)}</div>
                    </div>
                    <div className="rounded-xl border p-2">
                      Selisih
                      <div className={`font-semibold ${(shift.variance ?? 0) === 0 ? "" : "text-amber-700"}`}>
                        {shift.variance == null ? "—" : formatIDR(shift.variance)}
                      </div>
                    </div>
                  </div>
                  {shift.movements.length > 0 && (
                    <div className="mt-2 text-xs text-stone-600">
                      {shift.movements.map((movement) => (
                        <div key={movement.id} className="flex justify-between border-t border-stone-100 py-1 first:border-0">
                          <span>
                            {movement.type === "IN" ? "Kas masuk" : "Kas keluar"} · {movement.note}
                          </span>
                          <span>{formatIDR(movement.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
            Riwayat shift disimpan di PostgreSQL. Perubahan dan penutupan shift dilakukan dari halaman POS.
          </p>
        </div>
      )}

      {tab === "Pengaturan" && (
        <div className="mt-4 space-y-3">
          <section className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Sesi API</h2>
            <p className="mt-2 text-sm">{user} · {role} · tenant database</p>
            <p className="mt-1 text-xs text-stone-500">Sesi berlaku sampai {expiresAt ? new Date(expiresAt).toLocaleString("id-ID") : "—"}.</p>
            <button
              onClick={() => {
                clearApiSession();
                router.push("/login");
                router.refresh();
              }}
              className="mt-3 rounded-full border px-4 py-2 text-sm"
            >
              Keluar dari sesi
            </button>
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Ekspor data</h2>
            <p className="mt-1 text-xs text-stone-600">Ekspor laporan dari API mencakup maksimal 100 pesanan terbaru pada outlet ini. Data reservasi dan kebijakan DP masih prototipe browser.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={exportCsv} className="rounded-full bg-teal-700 px-4 py-2 text-sm font-semibold text-white">Ekspor CSV pesanan</button>
              <button onClick={exportJson} className="rounded-full border px-4 py-2 text-sm">Ekspor JSON</button>
            </div>
          </section>

          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
            <h2 className="text-sm font-semibold">Fitur yang belum tersambung ke database</h2>
            <p className="mt-1">Reservasi dan pembayaran DP, kebijakan DP, pengantaran/kurir, GPS, stok bahan, jurnal akuntansi tersimpan, dan payment gateway. Nilai di halaman prototipe tersebut tidak digunakan sebagai data transaksi resmi.</p>
          </section>
        </div>
      )}
    </div>
  );
}

