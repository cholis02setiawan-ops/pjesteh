import { describe, expect, it } from "vitest";
import { depositPolicies, products, variants } from "@/lib/data";
import { quoteDeposit, isWeekend } from "@/lib/reservations";
import { unitPrice, getModifier } from "@/lib/pricing";

describe("pricing", () => {
  it("adds variant and modifier deltas", () => {
    const product = products[0];
    const large = variants.find((variant) => variant.name === "Large") ?? variants[0];
    const modifier = getModifier("m_top_boba");
    const total = unitPrice(product, large.id, modifier ? [modifier.id] : []);
    expect(total).toBe(product.price + large.priceDelta + (modifier?.priceDelta ?? 0));
  });

  it("falls back to the first variant for an unknown id", () => {
    const product = products[0];
    expect(unitPrice(product, "does-not-exist")).toBe(product.price + variants[0].priceDelta);
  });
});

describe("quoteDeposit", () => {
  it("charges per pax on a weekend for the lesehan area", () => {
    const quote = quoteDeposit({
      partySize: 8,
      area: "Lesehan",
      date: "2026-09-26",
      policies: depositPolicies,
    });
    expect(isWeekend("2026-09-26")).toBe(true);
    expect(quote.policy?.id).toBe("pv_9f31");
    expect(quote.amount).toBe(200_000);
  });

  it("charges the flat weekday policy and respects the minimum", () => {
    const quote = quoteDeposit({
      partySize: 6,
      area: "Indoor",
      date: "2026-09-24",
      policies: depositPolicies,
    });
    expect(quote.policy?.id).toBe("pv_base");
    expect(quote.amount).toBe(50_000);
  });

  it("charges nothing for a small party", () => {
    const quote = quoteDeposit({
      partySize: 2,
      area: "Indoor",
      date: "2026-09-26",
      policies: depositPolicies,
    });
    expect(quote.amount).toBe(0);
    expect(quote.policy).toBeNull();
  });

  it("does not apply the lesehan weekend policy to indoor bookings", () => {
    const quote = quoteDeposit({
      partySize: 8,
      area: "Indoor",
      date: "2026-09-26",
      policies: depositPolicies,
    });
    expect(quote.policy?.id).not.toBe("pv_9f31");
  });
});
