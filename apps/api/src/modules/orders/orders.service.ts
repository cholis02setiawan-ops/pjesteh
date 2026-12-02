import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  EventStatus,
  OrderChannel,
  OrderStatus,
  PayableType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ShiftStatus,
  UserRole,
} from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import type { AuthUser } from "../../common/auth-user";
import { calculateOrderTotals, formatOrderNumber } from "./order-calculator";
import type { CreateOrderDto, PayOrderDto } from "./dto/create-order.dto";

const ORDER_INCLUDE = {
  outlet: true,
  lines: { include: { variant: { include: { product: true } } } },
  payments: true,
} satisfies Prisma.OrderHeaderInclude;

type FullOrder = Prisma.OrderHeaderGetPayload<{ include: typeof ORDER_INCLUDE }>;

const ALLOWED_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  [OrderStatus.WAITING_PAYMENT]: [OrderStatus.CANCELLED, OrderStatus.EXPIRED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [OrderStatus.READY, OrderStatus.CANCELLED],
  [OrderStatus.READY]: [OrderStatus.COMPLETED],
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private mapOrder(order: FullOrder) {
    const paid = order.payments.some(
      (payment) =>
        payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED,
    );
    const latestPayment = [...order.payments].sort(
      (a, b) => b.issuedAt.getTime() - a.issuedAt.getTime(),
    )[0];
    const settledPayment = order.payments
      .filter(
        (payment) =>
          payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED,
      )
      .sort((a, b) => (b.settledAt?.getTime() ?? 0) - (a.settledAt?.getTime() ?? 0))[0];

    return {
      id: order.id,
      number: order.orderNumber,
      channel: order.channel,
      status: order.status,
      outletCode: order.outlet.code,
      tableCode: order.tableCode,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryAddress: order.deliveryAddress,
      zoneName: order.zoneName,
      courierName: order.courierName,
      etaMinutes: order.etaMinutes,
      note: order.note,
      items: order.lines.map((line) => ({
        productId: line.variant.productId,
        name: line.variant.product.name,
        variantId: line.variantId,
        variantName: line.variant.name,
        qty: line.qty,
        unitPrice: Number(line.unitPrice),
        lineTotal: Number(line.lineTotal),
      })),
      subtotal: Number(order.subtotal),
      tax: Number(order.taxTotal),
      serviceCharge: Number(order.serviceCharge),
      deliveryFee: Number(order.deliveryFee),
      total: Number(order.grandTotal),
      amountPaid: Number(order.amountPaid),
      amountDue: Number(order.amountDue),
      shiftId: order.shiftId,
      paymentStatus: paid ? "PAID" : "UNPAID",
      paymentMethod: latestPayment?.method ?? "CASH",
      paidAt: settledPayment?.settledAt?.toISOString(),
      createdAt: order.placedAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  private assertTenant(order: { tenantId: string }, user: AuthUser) {
    if (order.tenantId !== user.tenantId) {
      throw new ForbiddenException("Order belongs to another tenant");
    }
  }

  private assertOutletAccess(order: { tenantId: string; outletId: string }, user: AuthUser) {
    this.assertTenant(order, user);
    const outletScoped =
      user.role === UserRole.CASHIER ||
      user.role === UserRole.BARISTA ||
      user.role === UserRole.COURIER;
    if (outletScoped && order.outletId !== user.outletId) {
      throw new ForbiddenException("Order belongs to another outlet");
    }
  }

  private async resolveOutlet(code: string, tenantSlug?: string, tenantId?: string) {
    const outlets = await this.prisma.outlet.findMany({
      where: {
        code,
        isActive: true,
        ...(tenantId ? { tenantId } : {}),
        ...(tenantSlug ? { tenant: { slug: tenantSlug } } : {}),
      },
      take: 2,
    });
    if (outlets.length === 0) throw new NotFoundException(`Outlet ${code} not found`);
    if (outlets.length > 1) {
      throw new BadRequestException(
        `Outlet code ${code} exists in multiple tenants; tenantSlug is required`,
      );
    }
    return outlets[0];
  }

  async create(dto: CreateOrderDto, user?: AuthUser) {
    if (dto.deliveryFee && dto.deliveryFee > 0) {
      throw new BadRequestException("Delivery fee must be calculated by the delivery service");
    }
    if (dto.shiftId && !user) {
      throw new BadRequestException("A shift can only be assigned by an authenticated staff member");
    }
    const outlet = await this.resolveOutlet(dto.outletCode, dto.tenantSlug, user?.tenantId);
    const outletScoped =
      user?.role === UserRole.CASHIER ||
      user?.role === UserRole.BARISTA ||
      user?.role === UserRole.COURIER;
    if (user && outletScoped && outlet.id !== user.outletId) {
      throw new ForbiddenException("Outlet belongs to another user");
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.orderHeader.findFirst({
        where: {
          tenantId: outlet.tenantId,
          outletId: outlet.id,
          idempotencyKey: dto.idempotencyKey,
        },
        include: ORDER_INCLUDE,
      });
      if (existing) return this.mapOrder(existing);
    }

    if (dto.shiftId) {
      const shift = await this.prisma.shift.findFirst({
        where: {
          id: dto.shiftId,
          tenantId: outlet.tenantId,
          outletId: outlet.id,
          status: ShiftStatus.OPEN,
        },
        select: { id: true },
      });
      if (!shift) {
        throw new BadRequestException("Shift not found or not open for this outlet");
      }
    }

    const variantIds = [...new Set(dto.items.map((item) => item.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: true },
    });
    const variantMap = new Map(variants.map((variant) => [variant.id, variant]));

    const priced = dto.items.map((item) => {
      const variant = variantMap.get(item.variantId);
      if (!variant) throw new BadRequestException(`Variant ${item.variantId} not found`);
      if (!variant.isActive || !variant.product.isActive) {
        throw new BadRequestException(`Variant ${item.variantId} is not available`);
      }
      if (variant.product.outletId !== outlet.id) {
        throw new BadRequestException(`Variant ${item.variantId} does not belong to this outlet`);
      }
      if (variant.productId !== item.productId) {
        throw new BadRequestException(`Product/variant mismatch for ${item.productId}`);
      }
      const unitPrice = Number(variant.product.basePrice) + Number(variant.priceDelta);
      return { ...item, unitPrice, lineTotal: unitPrice * item.qty };
    });

    const totals = calculateOrderTotals(priced, 0);
    // This endpoint is public (QR ordering), so it must never create a paid
    // order from client input. Cashiers settle orders through POST /:id/pay.
    const method = PaymentMethod.CASH;
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const sequence =
      (await this.prisma.orderHeader.count({
        where: { tenantId: outlet.tenantId, outletId: outlet.id, createdAt: { gte: startOfDay } },
      })) + 1;

    let created: { id: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
      const order = await tx.orderHeader.create({
        data: {
          tenantId: outlet.tenantId,
          outletId: outlet.id,
          orderNumber: formatOrderNumber(outlet.code, now, sequence),
          channel: dto.channel as OrderChannel,
          status: OrderStatus.WAITING_PAYMENT,
          shiftId: dto.shiftId,
          tableCode: dto.tableCode,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          deliveryAddress: dto.deliveryAddress,
          zoneName: dto.zoneName,
          courierName: dto.courierName,
          etaMinutes: dto.etaMinutes,
          note: dto.note,
          subtotal: totals.subtotal,
          taxTotal: totals.tax,
          serviceCharge: totals.serviceCharge,
          deliveryFee: totals.deliveryFee,
          grandTotal: totals.total,
          amountPaid: 0,
          amountDue: totals.total,
          idempotencyKey: dto.idempotencyKey,
          placedAt: now,
          confirmedAt: null,
          lines: {
            create: priced.map((item) => ({
              variantId: item.variantId,
              qty: item.qty,
              unitPrice: item.unitPrice,
              lineTotal: item.lineTotal,
              note: item.note,
            })),
          },
        },
      });

      await tx.payment.create({
        data: {
          tenantId: outlet.tenantId,
          payableType: PayableType.ORDER,
          payableId: order.id,
          orderId: order.id,
          method,
          amount: totals.total,
          status: PaymentStatus.PENDING,
          issuedAt: now,
          settledAt: null,
        },
      });

      await tx.domainEvent.create({
        data: {
          tenantId: outlet.tenantId,
          eventType: "order.created",
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            outletCode: outlet.code,
            total: totals.total,
            paid: false,
          },
          status: EventStatus.PENDING,
          orderId: order.id,
        },
      });

        return order;
      });
    } catch (error) {
      // A concurrent request with the same idempotency key can win the unique
      // index race. Return the winner instead of failing the retry.
      if (
        dto.idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await this.prisma.orderHeader.findFirst({
          where: {
            tenantId: outlet.tenantId,
            outletId: outlet.id,
            idempotencyKey: dto.idempotencyKey,
          },
          include: ORDER_INCLUDE,
        });
        if (existing) return this.mapOrder(existing);
      }
      throw error;
    }

    const full = await this.prisma.orderHeader.findUniqueOrThrow({
      where: { id: created.id },
      include: ORDER_INCLUDE,
    });
    return this.mapOrder(full);
  }

  async findAll(user: AuthUser, outletCode?: string, status?: OrderStatus) {
    const where: Prisma.OrderHeaderWhereInput = { tenantId: user.tenantId };
    if (outletCode) where.outlet = { code: outletCode };
    if (status) where.status = status;
    const outletScoped =
      user.role === UserRole.CASHIER ||
      user.role === UserRole.BARISTA ||
      user.role === UserRole.COURIER;
    if (outletScoped) {
      where.outletId = user.outletId ?? "__none__";
    }

    const orders = await this.prisma.orderHeader.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { placedAt: "desc" },
      take: 100,
    });
    return orders.map((order) => this.mapOrder(order));
  }

  async findOne(id: string, user: AuthUser) {
    const order = await this.prisma.orderHeader.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    this.assertOutletAccess(order, user);
    return this.mapOrder(order);
  }

  /**
   * Public, PII-free order tracking. The order UUID acts as an unguessable
   * reference; full customer details require an authenticated request.
   */
  async publicStatus(id: string) {
    const order = await this.prisma.orderHeader.findUnique({
      where: { id },
      select: {
        orderNumber: true,
        status: true,
        placedAt: true,
        updatedAt: true,
        payments: { select: { status: true } },
      },
    });
    if (!order) throw new NotFoundException(`Order ${id} not found`);

    const paid = order.payments.some(
      (payment) =>
        payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED,
    );
    return {
      number: order.orderNumber,
      status: order.status,
      paymentStatus: paid ? "PAID" : "UNPAID",
      createdAt: order.placedAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  async updateStatus(id: string, next: OrderStatus, user: AuthUser) {
    const current = await this.prisma.orderHeader.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`Order ${id} not found`);
    this.assertOutletAccess(current, user);
    if (current.status === next) return this.findOne(id, user);

    const allowed = ALLOWED_TRANSITIONS[current.status] ?? [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(`Cannot change status from ${current.status} to ${next}`);
    }

    await this.prisma.orderHeader.update({
      where: { id },
      data: {
        status: next,
        completedAt: next === OrderStatus.COMPLETED ? new Date() : undefined,
        cancelledAt: next === OrderStatus.CANCELLED ? new Date() : undefined,
      },
    });
    return this.findOne(id, user);
  }

  async pay(id: string, dto: PayOrderDto, user: AuthUser) {
    const order = await this.prisma.orderHeader.findUnique({
      where: { id },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    this.assertOutletAccess(order, user);

    const alreadyPaid = order.payments.some(
      (payment) =>
        payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED,
    );
    if (alreadyPaid) return this.findOne(id, user);
    if (order.status !== OrderStatus.WAITING_PAYMENT) {
      throw new BadRequestException(`Order in status ${order.status} cannot be paid`);
    }

    const shiftId = dto.shiftId ?? order.shiftId ?? undefined;
    if (shiftId) {
      const shift = await this.prisma.shift.findFirst({
        where: {
          id: shiftId,
          tenantId: order.tenantId,
          outletId: order.outletId,
          status: ShiftStatus.OPEN,
        },
        select: { id: true },
      });
      if (!shift) throw new BadRequestException("Shift not found or not open for this outlet");
    }

    const method = dto.method as PaymentMethod;
    const now = new Date();
    const pending = order.payments.find((payment) => payment.status === PaymentStatus.PENDING);

    try {
      await this.prisma.$transaction(async (tx) => {
        if (shiftId) {
          const activeShift = await tx.shift.updateMany({
            where: {
              id: shiftId,
              tenantId: order.tenantId,
              outletId: order.outletId,
              status: ShiftStatus.OPEN,
            },
            data: { updatedAt: now },
          });
          if (activeShift.count === 0) {
            throw new BadRequestException("Shift is not open for this outlet");
          }
        }
        // Conditional update claims the order exactly once. A concurrent
        // payment request blocks on the row lock, then sees count 0 after the
        // winner commits, preventing a double settlement.
        const claimed = await tx.orderHeader.updateMany({
          where: { id, status: OrderStatus.WAITING_PAYMENT },
          data: {
            status: OrderStatus.CONFIRMED,
            confirmedAt: now,
            amountPaid: order.grandTotal,
            amountDue: 0,
            shiftId,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(`Order ${order.orderNumber} is no longer awaiting payment`);
        }

        if (pending) {
          await tx.payment.update({
            where: { id: pending.id },
            data: { method, status: PaymentStatus.PAID, settledAt: now },
          });
        } else {
          await tx.payment.create({
            data: {
              tenantId: order.tenantId,
              payableType: PayableType.ORDER,
              payableId: order.id,
              orderId: order.id,
              method,
              amount: order.grandTotal,
              status: PaymentStatus.PAID,
              issuedAt: now,
              settledAt: now,
            },
          });
        }

        await tx.domainEvent.create({
          data: {
            tenantId: order.tenantId,
            eventType: "order.paid",
            payload: { orderId: order.id, orderNumber: order.orderNumber, method },
            status: EventStatus.PENDING,
            orderId: order.id,
          },
        });
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        // A retry after a concurrent settlement should return the paid order
        // instead of failing the client.
        const current = await this.prisma.orderHeader.findUnique({
          where: { id },
          include: { payments: true },
        });
        const settled = current?.payments.some(
          (payment) =>
            payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.SETTLED,
        );
        if (settled) return this.findOne(id, user);
      }
      throw error;
    }

    return this.findOne(id, user);
  }
}
