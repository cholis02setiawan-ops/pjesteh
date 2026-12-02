import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";

export const ORDER_CHANNELS = ["QR", "POS", "WEB", "DELIVERY"] as const;
export const PAYMENT_METHODS = [
  "CASH",
  "QRIS",
  "VA",
  "E_WALLET",
  "CARD",
  "VOUCHER",
  "COD",
] as const;

export const UPDATABLE_STATUSES = [
  "WAITING_PAYMENT",
  "CONFIRMED",
  "PREPARING",
  "READY",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const;

export class CreateOrderItemDto {
  @IsString()
  productId!: string;

  @IsString()
  variantId!: string;

  @IsInt()
  @Min(1)
  qty!: number;

  @IsOptional()
  @IsString()
  note?: string;
}

export class CreateOrderDto {
  @IsIn(ORDER_CHANNELS)
  channel!: (typeof ORDER_CHANNELS)[number];

  @IsString()
  outletCode!: string;

  /**
   * Optional for single-tenant deployments. Required when the outlet code
   * exists in more than one tenant.
   */
  @IsOptional()
  @IsString()
  tenantSlug?: string;

  @IsOptional()
  @IsString()
  tableCode?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  zoneName?: string;

  @IsOptional()
  @IsString()
  courierName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  etaMinutes?: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFee?: number;

  @IsOptional()
  @IsString()
  shiftId?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];
}

export class UpdateOrderStatusDto {
  @IsIn(UPDATABLE_STATUSES)
  status!: (typeof UPDATABLE_STATUSES)[number];
}

export class PayOrderDto {
  @IsIn(PAYMENT_METHODS)
  method!: (typeof PAYMENT_METHODS)[number];

  @IsOptional()
  @IsString()
  shiftId?: string;
}
