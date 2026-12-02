import { Type } from "class-transformer";
import { IsIn, IsNumber, IsOptional, IsString, Min } from "class-validator";

export class OpenShiftDto {
  @IsString()
  outletCode!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  openingFloat!: number;
}

export class CashMovementDto {
  @IsIn(["IN", "OUT"])
  type!: "IN" | "OUT";

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount!: number;

  @IsOptional()
  @IsString()
  note?: string;
}

export class CloseShiftDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  countedCash!: number;
}
