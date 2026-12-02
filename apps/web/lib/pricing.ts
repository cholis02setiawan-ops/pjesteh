"use client";

import { modifiers, variants, type Product } from "./data";

export type PricedModifier = { id: string; name: string; priceDelta: number };

export function getVariant(id: string) {
  return variants.find((variant) => variant.id === id) ?? variants[0];
}

export function getModifier(id: string): PricedModifier | null {
  for (const group of modifiers) {
    const option = group.options.find((item) => item.id === id);
    if (option) return { id: option.id, name: option.name, priceDelta: option.delta };
  }
  return null;
}

export function getModifiers(ids: string[]): PricedModifier[] {
  return ids.map(getModifier).filter((item): item is PricedModifier => item !== null);
}

export function unitPrice(product: Product, variantId: string, modifierIds: string[] = []): number {
  const variant = getVariant(variantId);
  const modifierTotal = getModifiers(modifierIds).reduce((sum, item) => sum + item.priceDelta, 0);
  return product.price + variant.priceDelta + modifierTotal;
}

export function modifierSummary(ids: string[]): string {
  const names = getModifiers(ids).map((item) => item.name);
  return names.length > 0 ? names.join(", ") : "Tanpa opsi tambahan";
}
