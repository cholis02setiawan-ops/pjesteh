import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const describeWithDatabase = hasDatabase ? describe : describe.skip;

describeWithDatabase("API integration (seeded PostgreSQL)", () => {
  let app: INestApplication;
  let ownerToken: string;
  let cashierToken: string;
  let baristaToken: string;
  let orderId: string;
  let productId: string;
  let variantId: string;

  const login = async (username: string) => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({
        username,
        password: process.env.SEED_PASSWORD,
        tenantSlug: "esteh",
      })
      .expect(201);
    return response.body.accessToken as string;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    ownerToken = await login("owner");
    cashierToken = await login("kasir");
    baristaToken = await login("barista");

    const menu = await request(app.getHttpServer())
      .get("/api/catalog/outlets/KRW01/menu?tenantSlug=esteh")
      .expect(200);
    const product = menu.body.categories[0].products[0];
    productId = product.id;
    variantId = product.variants[0].id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it("reports database health", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.database).toBe("up");
  });

  it("rejects unauthenticated order listing", async () => {
    await request(app.getHttpServer()).get("/api/orders").expect(401);
  });

  it("creates and updates database-backed outlets and products, then reconciles a POS shift", async () => {
    const suffix = Date.now().toString();
    const outletCode = `IT${suffix}`;
    const createdOutlet = await request(app.getHttpServer())
      .post("/api/catalog/outlets")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ code: outletCode, name: "Outlet Integration", address: "Jalan Test 1", phone: "08123456789" })
      .expect(201);
    expect(createdOutlet.body.code).toBe(outletCode);

    const updatedOutlet = await request(app.getHttpServer())
      .patch(`/api/catalog/outlets/${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Outlet Integration Updated", address: "Jalan Test 2" })
      .expect(200);
    expect(updatedOutlet.body.name).toBe("Outlet Integration Updated");
    expect(updatedOutlet.body.phone).toBe("08123456789");

    const sku = `IT-${suffix}`;
    const createdProduct = await request(app.getHttpServer())
      .post("/api/catalog/products")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        outletCode,
        sku,
        name: "Minuman Integration",
        category: "Integration",
        type: "BEVERAGE",
        price: 8500,
        isActive: true,
        variants: [{ name: "Reguler", priceDelta: 0 }],
      })
      .expect(201);
    const integrationProductId = createdProduct.body.id as string;
    const integrationVariantId = createdProduct.body.variants[0].id as string;

    const updatedProduct = await request(app.getHttpServer())
      .patch(`/api/catalog/products/${integrationProductId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        outletCode,
        sku,
        name: "Minuman Integration Update",
        category: "Integration",
        type: "BEVERAGE",
        price: 9000,
        isActive: true,
        variants: [{ name: "Reguler", priceDelta: 0 }],
      })
      .expect(200);
    expect(updatedProduct.body.price).toBe(9000);

    const managedProducts = await request(app.getHttpServer())
      .get(`/api/catalog/manage/products?outletCode=${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(managedProducts.body.some((product: { id: string }) => product.id === integrationProductId)).toBe(true);

    const openedShift = await request(app.getHttpServer())
      .post("/api/shifts")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ outletCode, openingFloat: 50_000 })
      .expect(201);
    const shiftId = openedShift.body.id as string;

    const posOrder = await request(app.getHttpServer())
      .post("/api/orders/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        channel: "POS",
        outletCode,
        shiftId,
        items: [{ productId: integrationProductId, variantId: integrationVariantId, qty: 1 }],
      })
      .expect(201);
    const paidOrder = await request(app.getHttpServer())
      .post(`/api/orders/${posOrder.body.id}/pay`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ method: "CASH", shiftId })
      .expect(201);
    expect(paidOrder.body.paymentStatus).toBe("PAID");
    expect(paidOrder.body.shiftId).toBe(shiftId);

    await request(app.getHttpServer())
      .post(`/api/shifts/${shiftId}/movements`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ type: "OUT", amount: 1000, note: "Biaya operasional tes" })
      .expect(201);

    const expectedCash = 50_000 + Number(paidOrder.body.total) - 1000;
    const closedShift = await request(app.getHttpServer())
      .post(`/api/shifts/${shiftId}/close`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ countedCash: expectedCash })
      .expect(201);
    expect(closedShift.status).toBe("CLOSED");
    expect(closedShift.expectedCash).toBe(expectedCash);
    expect(closedShift.variance).toBe(0);

    await request(app.getHttpServer())
      .delete(`/api/catalog/products/${integrationProductId}?outletCode=${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    const inactiveProducts = await request(app.getHttpServer())
      .get(`/api/catalog/manage/products?outletCode=${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(inactiveProducts.body.find((product: { id: string }) => product.id === integrationProductId).isActive).toBe(false);

    await request(app.getHttpServer())
      .patch(`/api/catalog/products/${integrationProductId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        outletCode,
        sku,
        name: "Minuman Integration Update",
        category: "Integration",
        type: "BEVERAGE",
        price: 9000,
        isActive: true,
        variants: [{ name: "Reguler", priceDelta: 0 }],
      })
      .expect(200);
    const publicProducts = await request(app.getHttpServer())
      .get(`/api/catalog/products?outletCode=${outletCode}&tenantSlug=esteh`)
      .expect(200);
    expect(publicProducts.body.some((product: { id: string }) => product.id === integrationProductId)).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/catalog/products/${integrationProductId}?outletCode=${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/catalog/outlets/${outletCode}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
  });

  it("creates an unpaid order and ignores client attempts to mark it paid", async () => {
    const payload = {
      channel: "QR",
      outletCode: "KRW01",
      tenantSlug: "esteh",
      tableCode: "M03",
      customerName: "Integration Test",
      items: [{ productId, variantId, qty: 2 }],
    };

    const response = await request(app.getHttpServer())
      .post("/api/orders")
      .set("Idempotency-Key", `it-${Date.now()}`)
      .send({ ...payload, paid: true })
      .expect(400);
    expect(JSON.stringify(response.body.message)).toContain("paid");

    const created = await request(app.getHttpServer())
      .post("/api/orders")
      .set("Idempotency-Key", `it-${Date.now()}`)
      .send(payload)
      .expect(201);

    expect(created.body.status).toBe("WAITING_PAYMENT");
    expect(created.body.paymentStatus).toBe("UNPAID");
    expect(created.body.total).toBeGreaterThan(0);
    orderId = created.body.id;
  });

  it("exposes a PII-free public status but protects full order details", async () => {
    const status = await request(app.getHttpServer())
      .get(`/api/orders/${orderId}/status`)
      .expect(200);
    expect(status.body.status).toBe("WAITING_PAYMENT");
    expect(status.body.paymentStatus).toBe("UNPAID");
    expect(status.body.number).toBeTruthy();
    expect(status.body.customerPhone).toBeUndefined();
    expect(status.body.deliveryAddress).toBeUndefined();

    await request(app.getHttpServer()).get(`/api/orders/${orderId}`).expect(401);

    const full = await request(app.getHttpServer())
      .get(`/api/orders/${orderId}`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(200);
    expect(full.body.id).toBe(orderId);
  });

  it("returns the same order for a repeated idempotency key", async () => {
    const key = `idem-${Date.now()}`;
    const payload = {
      channel: "QR",
      outletCode: "KRW01",
      tenantSlug: "esteh",
      idempotencyKey: key,
      items: [{ productId, variantId, qty: 1 }],
    };

    const first = await request(app.getHttpServer()).post("/api/orders").send(payload).expect(201);
    const second = await request(app.getHttpServer()).post("/api/orders").send(payload).expect(201);
    expect(second.body.id).toBe(first.body.id);

    const headerKey = `header-${Date.now()}`;
    const headerPayload = {
      channel: "QR",
      outletCode: "KRW01",
      tenantSlug: "esteh",
      items: [{ productId, variantId, qty: 1 }],
    };
    const headerFirst = await request(app.getHttpServer())
      .post("/api/orders")
      .set("Idempotency-Key", headerKey)
      .send(headerPayload)
      .expect(201);
    const headerSecond = await request(app.getHttpServer())
      .post("/api/orders")
      .set("Idempotency-Key", headerKey)
      .send(headerPayload)
      .expect(201);
    expect(headerSecond.body.id).toBe(headerFirst.body.id);
  });

  it("settles the order and advances it through the kitchen", async () => {
    const paid = await request(app.getHttpServer())
      .post(`/api/orders/${orderId}/pay`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ method: "CASH" })
      .expect(201);
    expect(paid.body.status).toBe("CONFIRMED");
    expect(paid.body.paymentStatus).toBe("PAID");

    for (const status of ["PREPARING", "READY", "COMPLETED"]) {
      const updated = await request(app.getHttpServer())
        .patch(`/api/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${baristaToken}`)
        .send({ status })
        .expect(200);
      expect(updated.body.status).toBe(status);
    }
  });

  it("includes the paid order in sales reports", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/reports/sales?outletCode=KRW01")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(response.body.orderCount).toBeGreaterThanOrEqual(1);
    expect(response.body.cashTotal).toBeGreaterThan(0);
  });

  it("exposes outbox status without claiming a worker exists", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/sync/status")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(response.body.pending).toBeGreaterThanOrEqual(1);
    expect(response.body.note).toContain("No background worker");
  });
});
