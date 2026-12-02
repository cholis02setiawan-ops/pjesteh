import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { OrderStatus, UserRole } from "@prisma/client";
import { OrdersService } from "./orders.service";
import { CreateOrderDto, PayOrderDto, UpdateOrderStatusDto } from "./dto/create-order.dto";
import { JwtAuthGuard } from "../../common/jwt-auth.guard";
import { RolesGuard } from "../../common/roles.guard";
import { Roles } from "../../common/roles.decorator";
import { Public } from "../../common/public.decorator";
import { CurrentUser } from "../../common/current-user.decorator";
import type { AuthUser } from "../../common/auth-user";

@Controller("orders")
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Public()
  @Post()
  createQr(@Body() dto: CreateOrderDto, @Headers("idempotency-key") headerKey?: string) {
    if (dto.channel !== "QR") {
      throw new BadRequestException("Public order creation is only available for QR orders");
    }
    return this.orders.create({ ...dto, idempotencyKey: headerKey ?? dto.idempotencyKey });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Post("staff")
  createStaff(
    @Body() dto: CreateOrderDto,
    @Headers("idempotency-key") headerKey: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (dto.channel !== "POS") {
      throw new BadRequestException("Only POS order creation is available for staff in this API version");
    }
    return this.orders.create({ ...dto, idempotencyKey: headerKey ?? dto.idempotencyKey }, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query("outletCode") outletCode?: string,
    @Query("status") status?: string,
  ) {
    const parsed = status && status in OrderStatus ? (status as OrderStatus) : undefined;
    return this.orders.findAll(user, outletCode, parsed);
  }

  @Public()
  @Get(":id/status")
  publicStatus(@Param("id") id: string) {
    return this.orders.publicStatus(id);
  }

  @UseGuards(JwtAuthGuard)
  @Get(":id")
  findOne(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.orders.findOne(id, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CASHIER, UserRole.BARISTA, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Patch(":id/status")
  updateStatus(
    @Param("id") id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateStatus(id, dto.status as OrderStatus, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Post(":id/pay")
  pay(@Param("id") id: string, @Body() dto: PayOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.pay(id, dto, user);
  }
}
