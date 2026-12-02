"use client";
import { products as defaultProducts, outlets as defaultOutlets, depositPolicies as defaultPolicies, type Product, type Outlet, type DepositPolicy } from "./data";

const K_PRODUCTS = "tehkita_products";
const K_OUTLETS = "tehkita_outlets";
const K_POLICIES = "tehkita_policies";
const K_META = "tehkita_meta";

export type SaveResult = { ok: boolean; error?: string; savedAt?: number };

function isQuotaError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

function write(key: string, value: unknown): SaveResult {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    const savedAt = Date.now();
    localStorage.setItem(K_META, JSON.stringify({ savedAt, key }));
    return { ok: true, savedAt };
  } catch (e) {
    if (isQuotaError(e)) {
      return { ok: false, error: "Penyimpanan browser penuh. Gambar produk terlalu besar atau terlalu banyak. Coba hapus gambar pada produk lain, atau kompres gambar sebelum diunggah." };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan" };
  }
}

export function lastSavedAt(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(K_META);
    return v ? (JSON.parse(v).savedAt as number) ?? null : null;
  } catch { return null; }
}

export function loadProducts(): Product[] {
  if (typeof window==="undefined") return defaultProducts;
  try { const v = localStorage.getItem(K_PRODUCTS); return v? JSON.parse(v) : defaultProducts; } catch { return defaultProducts; }
}
export function saveProducts(p: Product[]): SaveResult {
  const result = write(K_PRODUCTS, p);
  if (result.ok) window.dispatchEvent(new CustomEvent("tehkita:products"));
  return result;
}

export function loadOutlets(): Outlet[] {
  if (typeof window==="undefined") return defaultOutlets;
  try { const v = localStorage.getItem(K_OUTLETS); return v? JSON.parse(v) : defaultOutlets; } catch { return defaultOutlets; }
}
export function saveOutlets(o: Outlet[]): SaveResult {
  const result = write(K_OUTLETS, o);
  if (result.ok) window.dispatchEvent(new CustomEvent("tehkita:outlets"));
  return result;
}

export function loadPolicies(): DepositPolicy[] {
  if (typeof window==="undefined") return defaultPolicies;
  try { const v = localStorage.getItem(K_POLICIES); return v? JSON.parse(v) : defaultPolicies; } catch { return defaultPolicies; }
}
export function savePolicies(p: DepositPolicy[]): SaveResult {
  const result = write(K_POLICIES, p);
  if (result.ok) window.dispatchEvent(new CustomEvent("tehkita:policies"));
  return result;
}

export function resetProducts(): void { localStorage.removeItem(K_PRODUCTS); }
export function resetOutlets(): void { localStorage.removeItem(K_OUTLETS); }
export function resetPolicies(): void { localStorage.removeItem(K_POLICIES); }
export function resetMeta(): void { localStorage.removeItem(K_META); }

export function exportAll(): string {
  return JSON.stringify({
    products: loadProducts(),
    outlets: loadOutlets(),
    policies: loadPolicies(),
    exportedAt: new Date().toISOString(),
    version: "1.0"
  }, null, 2);
}

export function importAll(json: string): { ok: boolean; error?: string } {
  try {
    const data = JSON.parse(json);
    const checks: SaveResult[] = [];
    if (data.products) checks.push(saveProducts(data.products));
    if (data.outlets) checks.push(saveOutlets(data.outlets));
    if (data.policies) checks.push(savePolicies(data.policies));
    const failed = checks.find(c => !c.ok);
    if (failed) return { ok: false, error: failed.error };
    return { ok: true };
  } catch {
    return { ok: false, error: "Format JSON tidak valid" };
  }
}
