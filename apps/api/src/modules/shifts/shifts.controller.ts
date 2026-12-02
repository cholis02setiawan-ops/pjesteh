import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { CurrentUser } from "../../common/current-user.decorator";
import { Roles } from "../../common/roles.decorator";
import { RolesGuard } from "../../common/roles.guard";
import { JwtAuthGuard } from "../../common/jwt-auth.guard";
import type { AuthUser } from "../../common/auth-user";
import { CashMovementDto, CloseShiftDto, OpenShiftDto } from "./dto/shift.dto";
import { ShiftsService } from "./shifts.service";

@Controller("shifts")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Get("current")
  current(@CurrentUser() user: AuthUser, @Query("outletCode") outletCode?: string) {
    return this.shifts.current(user, outletCode);
  }

  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Get()
  list(@CurrentUser() user: AuthUser, @Query("outletCode") outletCode?: string) {
    return this.shifts.list(user, outletCode);
  }

  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Post()
  open(@Body() dto: OpenShiftDto, @CurrentUser() user: AuthUser) {
    return this.shifts.open(dto, user);
  }

  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Post(":id/movements")
  addMovement(
    @Param("id") id: string,
    @Body() dto: CashMovementDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shifts.addMovement(id, dto, user);
  }

  @Roles(UserRole.CASHIER, UserRole.SUPERVISOR, UserRole.ADMIN, UserRole.OWNER)
  @Post(":id/close")
  close(@Param("id") id: string, @Body() dto: CloseShiftDto, @CurrentUser() user: AuthUser) {
    return this.shifts.close(id, dto, user);
  }
}
