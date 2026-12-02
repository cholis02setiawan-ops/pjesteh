"use client";

/** Persisted cart lines. Scoped by table (QR) or by device (POS). */

export type CartLine = {
  key: string;
  productId: string;
  variantId: string;
  modifierIds: string[];
  qty: number;
  note?: string;
};

const PREFIX = "tehkita_cart_v1:";

export function cartKey(line: Pick<CartLine, "productId" | "variantId" | "modifierIds" | "note">): string {
  return [line.productId, line.variantId, [...line.modifierIds].sort().join("+"), line.note ?? ""].join("|");
}

export function loadCart(scope: string): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PREFIX + scope);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartLine[];
    return Array.isArray(parsed) ? parsed.filter((line) => line.qty > 0) : [];
  } catch {
    return [];
  }
}

export function saveCart(scope: string, lines: CartLine[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(PREFIX + scope, JSON.stringify(lines));
  window.dispatchEvent(new CustomEvent("tehkita:cart", { detail: scope }));
}

export function clearCart(scope: string): void {
  saveCart(scope, []);
}

export function addLine(lines: CartLine[], line: Omit<CartLine, "key">): CartLine[] {
  const key = cartKey(line);
  const existing = lines.find((item) => item.key === key);
  if (existing) {
    return lines.map((item) => (item.key === key ? { ...item, qty: item.qty + line.qty } : item));
  }
  return [...lines, { ...line, key }];
}

export function changeQty(lines: CartLine[], key: string, delta: number): CartLine[] {
  return lines.flatMap((line) => {
    if (line.key !== key) return [line];
    const qty = line.qty + delta;
    return qty > 0 ? [{ ...line, qty }] : [];
  });
}

export function removeLine(lines: CartLine[], key: string): CartLine[] {
  return lines.filter((line) => line.key !== key);
}
