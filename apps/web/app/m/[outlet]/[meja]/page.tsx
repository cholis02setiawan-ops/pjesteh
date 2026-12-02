"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/data";
import { formatIDR } from "@/lib/money";
import { ProductImage } from "@/lib/ProductImage";
import {
  addLine,
  changeQty,
  clearCart,
  loadCart,
  removeLine,
  saveCart,
  type CartLine,
} from "@/lib/cart";
import {
  statusLabel,
  type Order,
  type OrderStatus,
} from "@/lib/orders";
import {
  apiRequest,
  toWebOrder,
  type ApiOrder,
  type ApiProduct,
  TENANT_SLUG,
} from "@/lib/api";

const TIMELINE: OrderStatus[] = ["PENDING_PAYMENT", "CONFIRMED", "PREPARING", "READY", "COMPLETED"];

export default function QRMenu() {
  const params = useParams<{ outlet: string; meja: string }>();
  const outletCode = decodeURIComponent(String(params.outlet ?? "KRW01"));
  const tableCode = decodeURIComponent(String(params.meja ?? "M03"));
  const cartScope = `qr:${outletCode}:${tableCode}`;

  const [products, setProducts] = useState<Product[]>([]);
  const [outletName, setOutletName] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedVariant, setSelectedVariant] = useState<Record<string, string>>({});
  const [customerName, setCustomerName] = useState("");
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [tracked, setTracked] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setCart(loadCart(cartScope));
    setCartReady(true);
    let active = true;
    setLoading(true);
    apiRequest<{
      outlet: { name: string };
      categories: { name: string; products: ApiProduct[] }[];
    }>(`catalog/outlets/${encodeURIComponent(outletCode)}/menu?tenantSlug=${encodeURIComponent(TENANT_SLUG)}`)
      .then((menu) => {
        if (!active) return;
        setOutletName(menu.outlet.name);
        setProducts(menu.categories.flatMap((category) =>
          category.products.map((product) => ({
            id: product.id,
            sku: product.sku,
            name: product.name,
            type: product.type,
            durability_minutes: product.durabilityMinutes ?? 60,
            price: product.price,
            category: category.name,
            image: product.imageUrl ?? (product.type === "FOOD" ? "🍌" : "🍹"),
            is_active: true,
            variants: product.variants,
          })),
        ));
        setError("");
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Katalog gagal dimuat dari server.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cartScope, outletCode]);

  useEffect(() => {
    if (cartReady) saveCart(cartScope, cart);
  }, [cart, cartReady, cartScope]);

  useEffect(() => {
    if (!trackedId) {
      setTracked(null);
      return;
    }
    let active = true;
    const sync = async () => {
      try {
        const status = await apiRequest<{
          number: string;
          status: string;
          paymentStatus: "PAID" | "UNPAID";
          updatedAt: string;
        }>(`orders/${encodeURIComponent(trackedId)}/status`);
        if (!active) return;
        setTracked((current) =>
          current
            ? { ...current, status: status.status === "WAITING_PAYMENT" ? "PENDING_PAYMENT" : status.status as OrderStatus, paymentStatus: status.paymentStatus, updatedAt: status.updatedAt }
            : current,
        );
      } catch {
        // Keep the order receipt visible if the network is temporarily unavailable.
      }
    };
    void sync();
    const timer = window.setInterval(() => void sync(), 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [trackedId]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query),
    );
  }, [products, search]);

  const subtotal = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const product = products.find((item) => item.id === line.productId);
        if (!product) return sum;
        const variant = product.variants?.find((item) => item.id === line.variantId);
        return sum + (product.price + (variant?.priceDelta ?? 0)) * line.qty;
      }, 0),
    [cart, products],
  );
  const tax = Math.round(subtotal * 0.1);
  const total = subtotal + tax;

  function add(productId: string) {
    const product = products.find((item) => item.id === productId);
    const variantId = selectedVariant[productId] ?? product?.variants?.[0]?.id ?? "";
    setCart((current) => addLine(current, { productId, variantId, modifierIds: [], qty: 1 }));
  }

  async function submit() {
    if (cart.length === 0 || submitting) return;
    const items = cart.flatMap((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product || !product.variants?.some((variant) => variant.id === line.variantId)) return [];
      return [{ productId: product.id, variantId: line.variantId, qty: line.qty }];
    });
    if (items.length === 0) {
      setError("Produk di keranjang sudah tidak tersedia. Kosongkan keranjang lalu pilih lagi.");
      return;
    }

    setSubmitting(true);
    setError("");
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const order = await apiRequest<ApiOrder>("orders", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          channel: "QR",
          outletCode,
          tenantSlug: TENANT_SLUG,
          tableCode,
          customerName: customerName.trim() || `Tamu ${tableCode}`,
          items,
        }),
      });
      clearCart(cartScope);
      setCart([]);
      setIdempotencyKey("");
      setTrackedId(order.id);
      setTracked(toWebOrder(order));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pesanan gagal dikirim. Periksa koneksi lalu coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  if (tracked) {
    const activeIndex = TIMELINE.indexOf(tracked.status);
    return (
      <div className="mx-auto max-w-[620px] px-4 py-6">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <div className="text-2xl">✅</div>
          <div className="text-lg font-bold">Pesanan terkirim</div>
          <div className="text-sm text-stone-600">
            <b className="text-stone-900">{tracked.number}</b> · Meja {tracked.tableCode} · {outletName}
          </div>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-xs">
            Status: <span className="font-semibold text-amber-700">{statusLabel(tracked.status)}</span>
          </div>
          <div className="mt-1 text-xs text-stone-500">
             Pembayaran: tunai di kasir ·{" "}
            {tracked.paymentStatus === "PAID" ? "Lunas" : "Belum dibayar"}
          </div>

          <div className="mt-4 grid grid-cols-5 gap-1.5 text-[11px]">
            {TIMELINE.map((status, index) => (
              <div
                key={status}
                className={`rounded-xl border p-2 ${
                  activeIndex >= index
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-stone-200 bg-white text-stone-500"
                }`}
              >
                {statusLabel(status)}
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border bg-white p-3 text-left text-sm">
            <div className="font-semibold">
              Rincian · {tracked.items.reduce((sum, item) => sum + item.qty, 0)} item · {formatIDR(tracked.total)}
            </div>
            <ul className="mt-2 space-y-1 text-xs text-stone-600">
              {tracked.items.map((item, index) => (
                <li key={`${item.productId}-${index}`} className="flex justify-between gap-2">
                  <span>
                    {item.qty}× {item.name} · {item.variantName}
                    {item.modifiers.length > 0 ? ` (${item.modifiers.map((mod) => mod.name).join(", ")})` : ""}
                  </span>
                  <span>{formatIDR(item.unitPrice * item.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex justify-between border-t pt-2 text-xs">
              <span>PBJT 10%</span>
              <span>{formatIDR(tracked.tax)}</span>
            </div>
          </div>

          {tracked.status === "PENDING_PAYMENT" && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-900">
              Pesanan menunggu konfirmasi kasir. Buka <Link href="/pos" className="font-semibold underline">POS</Link>{" "}
              untuk menandai pembayaran; status di halaman ini ikut berubah.
            </div>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button
              onClick={() => setTrackedId(null)}
              className="w-full rounded-full bg-stone-900 py-2.5 text-sm text-white"
            >
              Pesan lagi
            </button>
            <Link
              href="/kds"
              className="w-full rounded-full border border-stone-300 bg-white py-2.5 text-center text-sm font-medium"
            >
              Lihat layar dapur
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[980px] px-4 py-4 sm:py-6">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-teal-700 px-3 py-1.5 font-medium text-white">
          {outletName} · Meja {tableCode}
        </span>
        <span className="rounded-full border bg-white px-3 py-1.5">Pesanan tamu · tanpa login</span>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-800">
          Menu dan pesanan tersimpan di server
        </span>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.7fr_0.9fr]">
        <div>
          <label className="sr-only" htmlFor="cari-menu">
            Cari menu
          </label>
          <input
            id="cari-menu"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari: es teh, pisang goreng..."
            className="w-full rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-teal-600"
          />

          {loading ? (
            <div className="mt-3 rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-stone-500">
              Memuat katalog outlet…
            </div>
          ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {filtered.map((product) => {
              const productVariants = product.variants ?? [];
              const variantId = selectedVariant[product.id] ?? productVariants[0]?.id ?? "";
              const variant = productVariants.find((item) => item.id === variantId) ?? productVariants[0];
              const price = product.price + (variant?.priceDelta ?? 0);
              return (
                <div key={product.id} className="rounded-2xl border border-stone-200 bg-white p-3">
                  <div className="flex gap-3">
                    <ProductImage
                      src={product.image}
                      emoji={product.image}
                      alt={product.name}
                      className="h-16 w-16 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold leading-tight">{product.name}</div>
                      <div className="text-xs text-stone-500">
                        {product.category} · {product.sku}
                      </div>
                      <div className="mt-1 text-sm font-bold">
                         {formatIDR(price)}{" "}
                         <span className="text-xs font-normal text-stone-500">/ {variant?.name ?? "Reguler"}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => add(product.id)}
                      className="self-start rounded-full bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      + Tambah
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {productVariants.map((variant) => (
                      <button
                        key={variant.id}
                        onClick={() =>
                          setSelectedVariant((current) => ({ ...current, [product.id]: variant.id }))
                        }
                        className={`rounded-full border px-2.5 py-1 text-xs ${
                          variantId === variant.id
                            ? "border-teal-700 bg-teal-700 text-white"
                            : "border-stone-200 bg-white"
                        }`}
                      >
                        {variant.name}
                        {variant.priceDelta ? ` +${formatIDR(variant.priceDelta)}` : ""}
                      </button>
                    ))}
                  </div>

                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-stone-500 sm:col-span-2">
                Tidak ada menu yang cocok dengan pencarian.
              </div>
            )}
          </div>
          )}
        </div>

        <aside className="rounded-2xl border border-stone-200 bg-white p-4 lg:sticky lg:top-[68px]">
          <div className="font-semibold">Keranjang · Meja {tableCode}</div>
          <div className="text-xs text-stone-500">Keranjang disimpan sementara di browser; order masuk ke server saat dikirim.</div>

          <div className="mt-3 max-h-[320px] space-y-2 overflow-auto pr-1">
            {cart.length === 0 ? (
              <div className="rounded-xl border border-dashed p-4 text-center text-sm text-stone-500">
                Keranjang kosong — tambah minuman.
              </div>
            ) : (
              cart.map((line) => {
                const product = products.find((item) => item.id === line.productId);
                if (!product) return null;
                const variant = product.variants?.find((item) => item.id === line.variantId);
                const linePrice = product.price + (variant?.priceDelta ?? 0);
                return (
                  <div key={line.key} className="rounded-xl border border-stone-100 p-2 text-sm">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium leading-tight">
                           {product.name} · {variant?.name ?? "Reguler"}
                        </div>
                        <div className="text-xs text-stone-500">
                         {formatIDR(linePrice)}
                        </div>
                      </div>
                      <button
                        onClick={() => setCart((current) => removeLine(current, line.key))}
                        className="text-xs text-red-600"
                      >
                        Hapus
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        onClick={() => setCart((current) => changeQty(current, line.key, -1))}
                        className="h-7 w-7 rounded-full border"
                        aria-label={`Kurangi ${product.name}`}
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm">{line.qty}</span>
                      <button
                        onClick={() => setCart((current) => changeQty(current, line.key, 1))}
                        className="h-7 w-7 rounded-full border"
                        aria-label={`Tambah ${product.name}`}
                      >
                        +
                      </button>
                      <span className="ml-auto text-sm font-semibold">{formatIDR(linePrice * line.qty)}</span>
                    </div>
                  </div>
                );
              })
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

          <label className="mt-2 block text-xs text-stone-500" htmlFor="nama-tamu">
            Nama panggilan
          </label>
          <input
            id="nama-tamu"
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            placeholder={`Tamu ${tableCode}`}
            className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
          />

          <button
            disabled={cart.length === 0 || loading || submitting}
            onClick={submit}
            className="mt-2 w-full rounded-full bg-amber-400 py-2.5 text-sm font-semibold text-stone-900 hover:bg-amber-300 disabled:opacity-50"
          >
            {submitting ? "Mengirim pesanan…" : `Kirim pesanan · ${formatIDR(total)}`}
          </button>
          {error && <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <p className="mt-2 text-[11px] leading-4 text-stone-500">
            Harga dan pajak dihitung ulang oleh server. Pesanan belum lunas dan masuk ke antrean kasir; KDS baru
            menampilkan pesanan setelah pembayaran dicatat oleh staf.
          </p>
        </aside>
      </div>
    </div>
  );
}
