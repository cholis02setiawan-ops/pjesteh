import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { ReportsService } from "./reports.service";
import { JwtAuthGuard } from "../../common/jwt-auth.guard";
import { RolesGuard } from "../../common/roles.guard";
import { Roles } from "../../common/roles.decorator";
import { CurrentUser } from "../../common/current-user.decorator";
import type { AuthUser } from "../../common/auth-user";

@Controller("reports")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.FINANCE, UserRole.SUPERVISOR)
  @Get("sales")
  sales(
    @CurrentUser() user: AuthUser,
    @Query("outletCode") outletCode?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.reports.sales({ tenantId: user.tenantId, outletCode, from, to });
  }
}
