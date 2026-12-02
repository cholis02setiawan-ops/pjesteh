import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from "class-validator";
import { UserRole } from "@prisma/client";
import { SyncService } from "./sync.service";
import { JwtAuthGuard } from "../../common/jwt-auth.guard";
import { RolesGuard } from "../../common/roles.guard";
import { Roles } from "../../common/roles.decorator";
import { CurrentUser } from "../../common/current-user.decorator";
import type { AuthUser } from "../../common/auth-user";

class AckEventsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  ids!: string[];
}

@Controller("sync")
@UseGuards(JwtAuthGuard, RolesGuard)
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.SUPERVISOR)
  @Get("status")
  status(@CurrentUser() user: AuthUser) {
    return this.sync.status(user.tenantId);
  }

  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @Post("events/ack")
  ack(@Body() dto: AckEventsDto, @CurrentUser() user: AuthUser) {
    return this.sync.ack(dto.ids, user.tenantId);
  }
}
