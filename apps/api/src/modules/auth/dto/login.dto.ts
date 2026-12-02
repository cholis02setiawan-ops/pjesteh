import { IsOptional, IsString, MinLength } from "class-validator";

export class LoginDto {
  @IsString()
  @MinLength(1)
  username!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  /**
   * Tenant slug. Optional for single-tenant deployments, required when the
   * same username exists in more than one tenant.
   */
  @IsOptional()
  @IsString()
  @MinLength(1)
  tenantSlug?: string;
}
