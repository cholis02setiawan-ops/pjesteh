import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class ProductVariantInputDto {
  @IsString()
  @MaxLength(60)
  name!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceDelta!: number;
}

export class UpsertProductDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  outletCode!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(80)
  sku!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(80)
  category!: string;

  @IsIn(["BEVERAGE", "FOOD", "PACKAGED"])
  type!: "BEVERAGE" | "FOOD" | "PACKAGED";

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  durabilityMinutes?: number | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants?: ProductVariantInputDto[];
}
