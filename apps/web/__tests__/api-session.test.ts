import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, getApiSession, getApiToken } from "@/lib/api";

const demoSession = JSON.stringify({
  accessToken: "",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  mode: "demo",
  user: {
    id: "local-demo-owner",
    username: "owner",
    fullName: "Owner Demo",
    role: "OWNER",
    tenant: "esteh",
    outlet: null,
  },
});

function stubDemoBrowser() {
  const storage = {
    getItem: vi.fn(() => demoSession),
    removeItem: vi.fn(),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  return storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local demo session", () => {
  it("is visible to the UI but never returns an API token", () => {
    stubDemoBrowser();

    expect(getApiSession()?.mode).toBe("demo");
    expect(getApiToken()).toBeNull();
  });

  it("blocks write requests before sending them", async () => {
    stubDemoBrowser();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("orders/staff", {
        method: "POST",
        body: JSON.stringify({ channel: "POS" }),
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the demo UI session when an API read returns 401", async () => {
    const storage = stubDemoBrowser();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 })),
    );

    await expect(apiRequest("orders", { authenticated: true })).rejects.toMatchObject({ status: 401 });
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(getApiSession()?.mode).toBe("demo");
  });
});
