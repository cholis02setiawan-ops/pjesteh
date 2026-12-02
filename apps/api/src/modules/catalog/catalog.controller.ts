import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { CatalogService } from "./catalog.service";
import { Public } from "../../common/public.decorator";
import { JwtAuthGuard } from "../../common/jwt-auth.guard";
import { RolesGuard } from "../../common/roles.guard";
import { Roles } from "../../common/roles.decorator";
import { CurrentUser } from "../../common/current-user.decorator";
import type { AuthUser } from "../../common/auth-user";
import { UpsertProductDto } from "./dto/product.dto";
import { CreateOutletDto, UpdateOutletDto } from "./dto/outlet.dto";

@Controller("catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get("outlets")
  outlets(@Query("tenantSlug") tenantSlug?: string) {
    return this.catalog.outlets(tenantSlug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @Post("outlets")
  createOutlet(@Body() dto: CreateOutletDto, @CurrentUser() user: AuthUser) {
    return this.catalog.createOutlet(dto, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @Patch("outlets/:code")
  updateOutlet(
    @Param("code") code: string,
    @Body() dto: UpdateOutletDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalog.updateOutlet(code, dto, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @Delete("outlets/:code")
  deactivateOutlet(@Param("code") code: string, @CurrentUser() user: AuthUser) {
    return this.catalog.deactivateOutlet(code, user);
  }

  @Public()
  @Get("outlets/:code/menu")
  menu(@Param("code") code: string, @Query("tenantSlug") tenantSlug?: string) {
    return this.catalog.menu(code, tenantSlug);
  }

  @Public()
  @Get("products")
  products(
    @Query("outletCode") outletCode = "KRW01",
    @Query("tenantSlug") tenantSlug?: string,
  ) {
    return this.catalog.products(outletCode, tenantSlug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.SUPERVISOR)
  @Get("manage/products")
  manageProducts(
    @Query("outletCode") outletCode = "KRW01",
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalog.manageProducts(outletCode, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.SUPERVISOR)
  @Post("products")
  createProduct(@Body() dto: UpsertProductDto, @CurrentUser() user: AuthUser) {
    return this.catalog.createProduct(dto, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch("products/:id")
  updateProduct(
    @Param("id") id: string,
    @Body() dto: UpsertProductDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalog.updateProduct(id, dto, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.SUPERVISOR)
  @Delete("products/:id")
  deactivateProduct(
    @Param("id") id: string,
    @Query("outletCode") outletCode: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalog.deactivateProduct(id, outletCode, user);
  }
}
