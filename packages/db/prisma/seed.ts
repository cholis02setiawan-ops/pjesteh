import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function hash(password: string) {
  return bcrypt.hash(password, 10);
}

async function main() {
  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword) {
    throw new Error("SEED_PASSWORD must be set before seeding demo accounts");
  }
  const passwordHash = await hash(seedPassword);

  const tenant = await prisma.tenant.upsert({
    where: { slug: "esteh" },
    update: { name: "Esteh Platform Demo" },
    create: { name: "Esteh Platform Demo", slug: "esteh" },
  });

  const outlet = await prisma.outlet.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "KRW01" } },
    update: { name: "Esteh Karawang", address: "Jl. Galuh Mas Raya No. 12, Karawang" },
    create: {
      tenantId: tenant.id,
      code: "KRW01",
      name: "Esteh Karawang",
      address: "Jl. Galuh Mas Raya No. 12, Karawang",
      phone: "0267-123456",
    },
  });

  const areas = await Promise.all(
    [
      { name: "Lesehan", capacity: 40, sortOrder: 1 },
      { name: "Indoor", capacity: 30, sortOrder: 2 },
      { name: "Outdoor", capacity: 20, sortOrder: 3 },
    ].map((area) =>
      prisma.area.upsert({
        where: { outletId_name: { outletId: outlet.id, name: area.name } },
        update: { capacity: area.capacity, sortOrder: area.sortOrder },
        create: { outletId: outlet.id, ...area },
      }),
    ),
  );

  await Promise.all(
    ["M01", "M02", "M03", "M04", "M05"].map((code) =>
      prisma.table.upsert({
        where: { outletId_code: { outletId: outlet.id, code } },
        update: {},
        create: { outletId: outlet.id, code, name: `Meja ${code}`, seats: 4 },
      }),
    ),
  );

  const categoryData = [
    { name: "Es Teh", sortOrder: 1 },
    { name: "Kopi", sortOrder: 2 },
    { name: "Snack", sortOrder: 3 },
  ];
  const categories = new Map<string, string>();
  for (const category of categoryData) {
    const row = await prisma.category.upsert({
      where: { outletId_name: { outletId: outlet.id, name: category.name } },
      update: { sortOrder: category.sortOrder },
      create: { outletId: outlet.id, ...category },
    });
    categories.set(row.name, row.id);
  }

  const productData = [
    {
      sku: "TEH-REG",
      name: "Es Teh Reguler",
      category: "Es Teh",
      basePrice: 6000,
      durabilityMinutes: 90,
      variants: [
        { name: "Reguler", priceDelta: 0 },
        { name: "Large", priceDelta: 3000 },
      ],
    },
    {
      sku: "TEH-LEMON",
      name: "Es Teh Lemon",
      category: "Es Teh",
      basePrice: 9000,
      durabilityMinutes: 90,
      variants: [
        { name: "Reguler", priceDelta: 0 },
        { name: "Large", priceDelta: 3000 },
      ],
    },
    {
      sku: "KOPI-AMER",
      name: "Americano",
      category: "Kopi",
      basePrice: 14000,
      durabilityMinutes: 60,
      variants: [
        { name: "Hot", priceDelta: 0 },
        { name: "Iced", priceDelta: 2000 },
      ],
    },
    {
      sku: "SNACK-PISANG",
      name: "Pisang Goreng",
      category: "Snack",
      basePrice: 12000,
      durabilityMinutes: 30,
      variants: [{ name: "Reguler", priceDelta: 0 }],
    },
  ];

  for (const item of productData) {
    const categoryId = categories.get(item.category);
    if (!categoryId) throw new Error(`Missing category ${item.category}`);

    const product = await prisma.product.upsert({
      where: { outletId_sku: { outletId: outlet.id, sku: item.sku } },
      update: {
        name: item.name,
        basePrice: item.basePrice,
        categoryId,
        durabilityMinutes: item.durabilityMinutes,
        isActive: true,
      },
      create: {
        outletId: outlet.id,
        categoryId,
        sku: item.sku,
        name: item.name,
        type: item.category === "Snack" ? "FOOD" : "BEVERAGE",
        basePrice: item.basePrice,
        durabilityMinutes: item.durabilityMinutes,
      },
    });

    for (const variant of item.variants) {
      await prisma.productVariant.upsert({
        where: { productId_name: { productId: product.id, name: variant.name } },
        update: { priceDelta: variant.priceDelta, isActive: true },
        create: { productId: product.id, name: variant.name, priceDelta: variant.priceDelta },
      });
    }
  }

  const users = [
    { username: "owner", fullName: "Owner Demo", role: "OWNER" as const, outletId: null },
    { username: "admin", fullName: "Admin Demo", role: "ADMIN" as const, outletId: outlet.id },
    { username: "kasir", fullName: "Kasir Demo", role: "CASHIER" as const, outletId: outlet.id },
    { username: "barista", fullName: "Barista Demo", role: "BARISTA" as const, outletId: outlet.id },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { tenantId_username: { tenantId: tenant.id, username: user.username } },
      update: { fullName: user.fullName, role: user.role, outletId: user.outletId, passwordHash },
      create: {
        tenantId: tenant.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        outletId: user.outletId,
        passwordHash,
      },
    });
  }

  const existingPolicy = await prisma.depositPolicy.findFirst({
    where: { tenantId: tenant.id, name: "Lesehan akhir pekan" },
  });
  if (!existingPolicy) {
    await prisma.depositPolicy.create({
      data: {
        tenantId: tenant.id,
        outletId: outlet.id,
        name: "Lesehan akhir pekan",
        calcMethod: "PER_PAX",
        value: 25_000,
        minPartySize: 6,
        scope: { areaNames: ["Lesehan"], days: ["SATURDAY", "SUNDAY"] },
        paymentWindowMin: 60,
        onArrival: "DEDUCT",
        priority: 10,
      },
    });
  }

  const zones = [
    { name: "Zona 1 (<= 3 km)", baseFee: 8_000, perKmFee: 2_500, boundary: { radiusKm: 3 } },
    { name: "Zona 2 (3-6 km)", baseFee: 12_000, perKmFee: 2_500, boundary: { radiusKm: 6 } },
    { name: "Zona 3 (6-10 km)", baseFee: 18_000, perKmFee: 3_000, boundary: { radiusKm: 10 } },
  ];
  for (const zone of zones) {
    const existing = await prisma.deliveryZone.findFirst({
      where: { outletId: outlet.id, name: zone.name },
    });
    if (!existing) {
      await prisma.deliveryZone.create({
        data: {
          outletId: outlet.id,
          name: zone.name,
          boundary: zone.boundary,
          pricingModel: "BASE_PLUS_PER_KM",
          baseFee: zone.baseFee,
          perKmFee: zone.perKmFee,
        },
      });
    }
  }

  const accounts = [
    { code: "1-1100", name: "Kas di laci", type: "ASSET" as const, normalBalance: "DEBIT" as const, isCashEquivalent: true, isPostable: true },
    { code: "1-1200", name: "Bank", type: "ASSET" as const, normalBalance: "DEBIT" as const, isCashEquivalent: true, isPostable: true },
    { code: "1-1300", name: "Piutang gateway", type: "ASSET" as const, normalBalance: "DEBIT" as const, isPostable: true },
    { code: "2-1200", name: "Pendapatan diterima dimuka", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isPostable: true },
    { code: "2-1300", name: "Utang PBJT", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isPostable: true },
    { code: "4-1100", name: "Penjualan minuman", type: "REVENUE" as const, normalBalance: "CREDIT" as const, isPostable: true },
    { code: "4-1200", name: "Penjualan makanan", type: "REVENUE" as const, normalBalance: "CREDIT" as const, isPostable: true },
    { code: "5-1100", name: "Harga pokok penjualan", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isPostable: true },
    { code: "6-1100", name: "Selisih kas", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isPostable: true },
  ];
  for (const account of accounts) {
    await prisma.chartOfAccount.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: account.code } },
      update: { name: account.name, type: account.type, normalBalance: account.normalBalance },
      create: { tenantId: tenant.id, ...account },
    });
  }

  console.log("Seed complete.");
  console.log(`Outlet: ${outlet.code} (${outlet.name})`);
  console.log(`Users: ${users.map((user) => user.username).join(", ")}`);
  console.log("Password for demo users: configured via SEED_PASSWORD.");
  console.log(`Areas: ${areas.map((area) => area.name).join(", ")}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
