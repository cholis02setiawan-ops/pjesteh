export type PricedItem = { unitPrice: number; qty: number };

export type OrderTotals = {
  subtotal: number;
  tax: number;
  serviceCharge: number;
  deliveryFee: number;
  total: number;
};

export function calculateOrderTotals(
  items: PricedItem[],
  deliveryFee = 0,
  taxRate = 0.1,
): OrderTotals {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const tax = Math.round(subtotal * taxRate);
  const serviceCharge = 0;
  return {
    subtotal,
    tax,
    serviceCharge,
    deliveryFee: Math.max(0, Math.round(deliveryFee)),
    total: subtotal + tax + serviceCharge + Math.max(0, Math.round(deliveryFee)),
  };
}

export function formatOrderNumber(outletCode: string, at: Date, sequence: number): string {
  const day = at.toISOString().slice(0, 10).replace(/-/g, "");
  return `${outletCode}-${day}-${String(sequence).padStart(4, "0")}`;
}
