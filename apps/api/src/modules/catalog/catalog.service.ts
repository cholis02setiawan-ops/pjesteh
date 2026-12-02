import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import type { AuthUser } from "../../common/auth-user";
import type { UpsertProductDto } from "./dto/product.dto";
import type { CreateOutletDto, UpdateOutletDto } from "./dto/outlet.dto";

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async outlets(tenantSlug?: string) {
    if (!tenantSlug) {
      const activeTenants = await this.prisma.tenant.count({ where: { isActive: true } });
      if (activeTenants > 1) {
        throw new BadRequestException("tenantSlug is required when more than one active tenant exists");
      }
    }
    return this.prisma.outlet.findMany({
      where: {
        isActive: true,
        tenant: {
          isActive: true,
          ...(tenantSlug ? { slug: tenantSlug } : {}),
        },
      },
      select: { code: true, name: true, address: true, phone: true },
      orderBy: { code: "asc" },
    });
  }

  async createOutlet(dto: CreateOutletDto, user: AuthUser) {
    const existing = await this.prisma.outlet.findFirst({
      where: { tenantId: user.tenantId, code: dto.code.trim().toUpperCase() },
      select: { id: true },
    });
    if (existing) throw new ConflictException(`Outlet ${dto.code} already exists`);
    return this.prisma.outlet.create({
      data: {
        tenantId: user.tenantId,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        address: dto.address.trim(),
        phone: dto.phone?.trim() || null,
      },
      select: { code: true, name: true, address: true, phone: true, isActive: true },
    });
  }

  async updateOutlet(code: string, dto: UpdateOutletDto, user: AuthUser) {
    const result = await this.prisma.outlet.updateMany({
      where: { tenantId: user.tenantId, code, isActive: true },
      data: {
        name: dto.name.trim(),
        address: dto.address.trim(),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
      },
    });
    if (result.count === 0) throw new NotFoundException(`Outlet ${code} not found`);
    return this.prisma.outlet.findFirstOrThrow({
      where: { tenantId: user.tenantId, code },
      select: { code: true, name: true, address: true, phone: true, isActive: true },
    });
  }

  async deactivateOutlet(code: string, user: AuthUser) {
    const result = await this.prisma.outlet.updateMany({
      where: { tenantId: user.tenantId, code, isActive: true },
      data: { isActive: false },
    });
    if (result.count === 0) throw new NotFoundException(`Active outlet ${code} not found`);
    return { code, isActive: false };
  }

  async menu(outletCode: string, tenantSlug?: string) {
    const outlets = await this.prisma.outlet.findMany({
      where: {
        code: outletCode,
        isActive: true,
        ...(tenantSlug ? { tenant: { slug: tenantSlug } } : {}),
      },
      select: { id: true, code: true, name: true, address: true, phone: true },
      take: 2,
    });
    if (outlets.length === 0) throw new NotFoundException(`Outlet ${outletCode} not found`);
    if (outlets.length > 1) {
      throw new BadRequestException(
        `Outlet code ${outletCode} exists in multiple tenants; tenantSlug is required`,
      );
    }
    const outlet = outlets[0];

    const categories = await this.prisma.category.findMany({
      where: { outletId: outlet.id, isActive: true },
      orderBy: { sortOrder: "asc" },
      include: {
        products: {
          where: { isActive: true },
          orderBy: { name: "asc" },
          include: {
            variants: { where: { isActive: true }, orderBy: { name: "asc" } },
          },
        },
      },
    });

    return {
      outlet,
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        products: category.products.map((product) => ({
          id: product.id,
          sku: product.sku,
          name: product.name,
          type: product.type,
          price: Number(product.basePrice),
          imageUrl: product.imageUrl,
          durabilityMinutes: product.durabilityMinutes,
          variants: product.variants.map((variant) => ({
            id: variant.id,
            name: variant.name,
            priceDelta: Number(variant.priceDelta),
          })),
        })),
      })),
    };
  }

  async products(outletCode: string, tenantSlug?: string) {
    const menu = await this.menu(outletCode, tenantSlug);
    return menu.categories.flatMap((category) =>
      category.products.map((product) => ({ ...product, category: category.name })),
    );
  }

  async manageProducts(outletCode: string, user: AuthUser) {
    const outlet = await this.productOutlet(outletCode, user);
    const products = await this.prisma.product.findMany({
      where: { outletId: outlet.id },
      include: {
        category: true,
        variants: { orderBy: { name: "asc" } },
      },
      orderBy: { name: "asc" },
    });
    return products.map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      type: product.type,
      price: Number(product.basePrice),
      imageUrl: product.imageUrl,
      durabilityMinutes: product.durabilityMinutes,
      category: product.category.name,
      isActive: product.isActive,
      variants: product.variants.filter((variant) => variant.isActive).map((variant) => ({
        id: variant.id,
        name: variant.name,
        priceDelta: Number(variant.priceDelta),
      })),
    }));
  }

  private async productOutlet(code: string, user: AuthUser) {
    const outlet = await this.prisma.outlet.findFirst({
      where: { code, tenantId: user.tenantId, isActive: true },
    });
    if (!outlet) throw new NotFoundException(`Outlet ${code} not found`);
    const outletScoped =
      user.role === UserRole.CASHIER ||
      user.role === UserRole.BARISTA ||
      user.role === UserRole.COURIER;
    if (outletScoped && outlet.id !== user.outletId) {
      throw new ForbiddenException("Outlet belongs to another user");
    }
    return outlet;
  }

  private async categoryId(outletId: string, name: string) {
    const category = await this.prisma.category.upsert({
      where: { outletId_name: { outletId, name: name.trim() } },
      update: { isActive: true },
      create: { outletId, name: name.trim() },
    });
    return category.id;
  }

  async createProduct(dto: UpsertProductDto, user: AuthUser) {
    const outlet = await this.productOutlet(dto.outletCode, user);
    const duplicate = await this.prisma.product.findFirst({
      where: { outletId: outlet.id, sku: dto.sku.trim() },
      select: { id: true },
    });
    if (duplicate) throw new ConflictException(`SKU ${dto.sku} already exists at this outlet`);
    const categoryId = await this.categoryId(outlet.id, dto.category);
    const variants = dto.variants?.length ? dto.variants : [{ name: "Reguler", priceDelta: 0 }];
    const product = await this.prisma.product.create({
      data: {
        outletId: outlet.id,
        categoryId,
        sku: dto.sku.trim(),
        name: dto.name.trim(),
        type: dto.type,
        basePrice: dto.price,
        imageUrl: dto.imageUrl || null,
        durabilityMinutes: dto.durabilityMinutes ?? null,
        isActive: dto.isActive ?? true,
        variants: {
          create: variants.map((variant) => ({
            name: variant.name.trim(),
            priceDelta: variant.priceDelta,
          })),
        },
      },
      include: {
        category: true,
        variants: { orderBy: { name: "asc" } },
      },
    });
    return {
      ...product,
      price: Number(product.basePrice),
      category: product.category.name,
      imageUrl: product.imageUrl,
      durabilityMinutes: product.durabilityMinutes,
      variants: product.variants.map((variant) => ({
        ...variant,
        priceDelta: Number(variant.priceDelta),
      })),
    };
  }

  async updateProduct(id: string, dto: UpsertProductDto, user: AuthUser) {
    const outlet = await this.productOutlet(dto.outletCode, user);
    const current = await this.prisma.product.findFirst({
      where: { id, outletId: outlet.id },
      include: { variants: true },
    });
    if (!current) throw new NotFoundException(`Product ${id} not found`);
    const duplicateSku = await this.prisma.product.findFirst({
      where: { outletId: outlet.id, sku: dto.sku.trim(), id: { not: id } },
      select: { id: true },
    });
    if (duplicateSku) throw new ConflictException(`SKU ${dto.sku} already exists at this outlet`);

    const categoryId = await this.categoryId(outlet.id, dto.category);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          categoryId,
          sku: dto.sku.trim(),
          name: dto.name.trim(),
          type: dto.type,
          basePrice: dto.price,
          imageUrl: dto.imageUrl || null,
          durabilityMinutes: dto.durabilityMinutes ?? null,
          isActive: dto.isActive ?? current.isActive,
        },
      });
      if (dto.variants) {
        const names = dto.variants.map((variant) => variant.name.trim());
        await tx.productVariant.updateMany({
          where: { productId: id, name: { notIn: names } },
          data: { isActive: false },
        });
        for (const variant of dto.variants) {
          await tx.productVariant.upsert({
            where: { productId_name: { productId: id, name: variant.name.trim() } },
            update: { priceDelta: variant.priceDelta, isActive: true },
            create: {
              productId: id,
              name: variant.name.trim(),
              priceDelta: variant.priceDelta,
            },
          });
        }
      }
      return tx.product.findUniqueOrThrow({
        where: { id },
        include: { category: true, variants: { orderBy: { name: "asc" } } },
      });
    });
    return {
      ...updated,
      price: Number(updated.basePrice),
      category: updated.category.name,
      imageUrl: updated.imageUrl,
      durabilityMinutes: updated.durabilityMinutes,
      variants: updated.variants.map((variant) => ({
        ...variant,
        priceDelta: Number(variant.priceDelta),
      })),
    };
  }

  async deactivateProduct(id: string, outletCode: string, user: AuthUser) {
    const outlet = await this.productOutlet(outletCode, user);
    const result = await this.prisma.product.updateMany({
      where: { id, outletId: outlet.id, isActive: true },
      data: { isActive: false },
    });
    if (result.count === 0) throw new NotFoundException(`Active product ${id} not found`);
    return { id, isActive: false };
  }
}
