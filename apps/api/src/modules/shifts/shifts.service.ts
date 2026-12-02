import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CashMovementType,
  PaymentStatus,
  Prisma,
  ShiftStatus,
  UserRole,
} from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import type { AuthUser } from "../../common/auth-user";
import type { CashMovementDto, CloseShiftDto, OpenShiftDto } from "./dto/shift.dto";

const SHIFT_INCLUDE = {
  outlet: true,
  staff: true,
  cashMoves: { orderBy: { createdAt: "asc" as const } },
  orders: {
    include: { payments: true },
  },
} satisfies Prisma.ShiftInclude;

type ShiftWithActivity = Prisma.ShiftGetPayload<{ include: typeof SHIFT_INCLUDE }>;

@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  private async outletFor(code: string, user: AuthUser) {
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

  private async assertShiftAccess(id: string, user: AuthUser) {
    const shift = await this.prisma.shift.findFirst({
      where: { id, tenantId: user.tenantId },
      include: SHIFT_INCLUDE,
    });
    if (!shift) throw new NotFoundException(`Shift ${id} not found`);
    const outletScoped =
      user.role === UserRole.CASHIER ||
      user.role === UserRole.BARISTA ||
      user.role === UserRole.COURIER;
    if (outletScoped && shift.outletId !== user.outletId) {
      throw new ForbiddenException("Shift belongs to another outlet");
    }
    return shift;
  }

  private mapShift(shift: ShiftWithActivity) {
    const movements = shift.cashMoves;
    const paidCash = shift.orders.reduce(
      (sum, order) =>
        sum +
        (order.status === "CANCELLED"
          ? 0
          : order.payments
          .filter(
            (payment) =>
              payment.method === "CASH" &&
              (payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED),
          )
          .reduce((paymentSum, payment) => paymentSum + Number(payment.amount), 0)),
      0,
    );
    const movementTotal = movements.reduce(
      (sum, movement) => sum + (movement.type === CashMovementType.IN ? 1 : -1) * Number(movement.amount),
      0,
    );
    const expectedCash = Number(shift.openedFloat) + paidCash + movementTotal;

    return {
      id: shift.id,
      number: `SHIFT-${String(shift.shiftNumber).padStart(4, "0")}`,
      outletCode: shift.outlet.code,
      staffName: shift.staff.fullName,
      openingFloat: Number(shift.openedFloat),
      status: shift.status,
      openedAt: shift.openedAt.toISOString(),
      closedAt: shift.closedAt?.toISOString(),
      countedCash: shift.countedCash == null ? undefined : Number(shift.countedCash),
      expectedCash: shift.status === ShiftStatus.CLOSED ? Number(shift.expectedCash) : expectedCash,
      variance: shift.variance == null ? undefined : Number(shift.variance),
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        amount: Number(movement.amount),
        note: movement.note ?? "",
        at: movement.createdAt.toISOString(),
      })),
    };
  }

  async current(user: AuthUser, outletCode?: string) {
    const code = outletCode ?? (
      user.outletId
        ? (await this.prisma.outlet.findUnique({ where: { id: user.outletId }, select: { code: true } }))?.code
        : undefined
    );
    if (!code) throw new BadRequestException("outletCode is required for this account");
    const outlet = await this.outletFor(code, user);
    const shift = await this.prisma.shift.findFirst({
      where: { tenantId: user.tenantId, outletId: outlet.id, status: ShiftStatus.OPEN },
      include: SHIFT_INCLUDE,
      orderBy: { openedAt: "desc" },
    });
    return shift ? this.mapShift(shift) : null;
  }

  async list(user: AuthUser, outletCode?: string) {
    const where: { tenantId: string; outletId?: string } = { tenantId: user.tenantId };
    if (outletCode) where.outletId = (await this.outletFor(outletCode, user)).id;
    else if (user.outletId) where.outletId = user.outletId;
    const shifts = await this.prisma.shift.findMany({
      where,
      include: SHIFT_INCLUDE,
      orderBy: { openedAt: "desc" },
      take: 100,
    });
    return shifts.map((shift) => this.mapShift(shift));
  }

  async open(dto: OpenShiftDto, user: AuthUser) {
    const outlet = await this.outletFor(dto.outletCode, user);
    const existing = await this.prisma.shift.findFirst({
      where: { tenantId: user.tenantId, outletId: outlet.id, status: ShiftStatus.OPEN },
      include: SHIFT_INCLUDE,
    });
    if (existing) return this.mapShift(existing);

    const shiftNumber =
      (await this.prisma.shift.count({ where: { tenantId: user.tenantId, outletId: outlet.id } })) + 1;
    try {
      const shift = await this.prisma.shift.create({
        data: {
          tenantId: user.tenantId,
          outletId: outlet.id,
          shiftNumber,
          staffId: user.sub,
          openedBy: user.sub,
          openedAt: new Date(),
          openedFloat: dto.openingFloat,
          expectedCash: dto.openingFloat,
          status: ShiftStatus.OPEN,
        },
        include: SHIFT_INCLUDE,
      });
      return this.mapShift(shift);
    } catch (error) {
      const raced = await this.prisma.shift.findFirst({
        where: { tenantId: user.tenantId, outletId: outlet.id, status: ShiftStatus.OPEN },
        include: SHIFT_INCLUDE,
      });
      if (raced) return this.mapShift(raced);
      throw error;
    }
  }

  async addMovement(id: string, dto: CashMovementDto, user: AuthUser) {
    const shift = await this.assertShiftAccess(id, user);
    if (shift.status !== ShiftStatus.OPEN) throw new BadRequestException("Shift is already closed");
    const movementId = await this.prisma.$transaction(async (tx) => {
      const active = await tx.shift.updateMany({
        where: { id, tenantId: user.tenantId, status: ShiftStatus.OPEN },
        data: { updatedAt: new Date() },
      });
      if (active.count === 0) throw new ConflictException("Shift is already closed");
      const movement = await tx.cashMovement.create({
        data: {
          tenantId: user.tenantId,
          shiftId: id,
          type: dto.type as CashMovementType,
          amount: dto.amount,
          note: dto.note?.trim() || (dto.type === "IN" ? "Kas masuk" : "Kas keluar"),
        },
      });
      return movement.id;
    });
    const updated = await this.prisma.shift.findUniqueOrThrow({
      where: { id: shift.id },
      include: SHIFT_INCLUDE,
    });
    return { shift: this.mapShift(updated), movementId };
  }

  async close(id: string, dto: CloseShiftDto, user: AuthUser) {
    await this.assertShiftAccess(id, user);
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.shift.updateMany({
        where: { id, tenantId: user.tenantId, status: ShiftStatus.OPEN },
        data: { updatedAt: now },
      });
      if (claimed.count === 0) throw new ConflictException("Shift is already closed");

      const shift = await tx.shift.findUniqueOrThrow({
        where: { id },
        include: SHIFT_INCLUDE,
      });
      const expectedCash = this.mapShift(shift).expectedCash ?? Number(shift.openedFloat);
      const closed = await tx.shift.update({
        where: { id },
        data: {
          status: ShiftStatus.CLOSED,
          closedAt: now,
          closedBy: user.sub,
          countedCash: dto.countedCash,
          expectedCash,
          variance: dto.countedCash - expectedCash,
        },
        include: SHIFT_INCLUDE,
      });
      return this.mapShift(closed);
    });
  }
}
