import { describe, expect, it } from "vitest";
import type { DepositPolicy } from "@/lib/data";
import { isWeekend, quoteDeposit } from "@/lib/reservations";

const weekendPolicy: DepositPolicy = {
  id: "weekend",
  name: "Akhir pekan lesehan",
  calc_method: "PER_PAX",
  value: 25_000,
  min_party_size: 6,
  scope: "Outlet KRW01 - Area Lesehan - Weekend",
  payment_window_minutes: 60,
  on_arrival: "DEDUCT",
  priority: 10,
  cancellation_tiers: [],
};

const weekdayPolicy: DepositPolicy = {
  id: "weekday",
  name: "Hari biasa",
  calc_method: "FLAT",
  value: 50_000,
  min_amount: 50_000,
  max_amount: 500_000,
  min_party_size: 6,
  scope: "Semua area - Hari biasa",
  payment_window_minutes: 60,
  on_arrival: "DEDUCT",
  priority: 1,
  cancellation_tiers: [],
};

const policies = [weekendPolicy, weekdayPolicy];

describe("reservation deposit quoting", () => {
  it("detects weekends from the reservation date", () => {
    expect(isWeekend("2026-12-05")).toBe(true);
    expect(isWeekend("2026-12-06")).toBe(true);
    expect(isWeekend("2026-12-07")).toBe(false);
  });

  it("selects the weekend lesehan policy and charges per person", () => {
    const quote = quoteDeposit({
      partySize: 8,
      area: "Lesehan",
      date: "2026-12-05",
      policies,
    });

    expect(quote.policy?.id).toBe("weekend");
    expect(quote.amount).toBe(200_000);
  });

  it("falls back to the weekday flat policy outside weekends", () => {
    const quote = quoteDeposit({
      partySize: 6,
      area: "Indoor",
      date: "2026-12-07",
      policies,
    });

    expect(quote.policy?.id).toBe("weekday");
    expect(quote.amount).toBe(50_000);
  });

  it("clamps policy amounts and returns zero when no policy applies", () => {
    const capped = quoteDeposit({
      partySize: 6,
      area: "Indoor",
      date: "2026-12-07",
      policies: [{ ...weekdayPolicy, value: 900_000, max_amount: 100_000 }],
    });
    expect(capped.amount).toBe(100_000);

    const none = quoteDeposit({
      partySize: 2,
      area: "Indoor",
      date: "2026-12-07",
      policies,
    });
    expect(none.policy).toBeNull();
    expect(none.amount).toBe(0);
  });
});
