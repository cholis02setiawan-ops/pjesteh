import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";

const REPORT_INCLUDE = {
  lines: { include: { variant: { include: { product: true } } } },
  payments: true,
} satisfies Prisma.OrderHeaderInclude;

type ReportOrder = Prisma.OrderHeaderGetPayload<{ include: typeof REPORT_INCLUDE }>;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDate(
    value: string | undefined,
    label: string,
    endOfDay = false,
  ): Date | undefined {
    if (!value) return undefined;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const date = new Date(dateOnly ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}` : value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException(`${label} is not a valid date`);
    return date;
  }

  async sales(input: {
    tenantId: string;
    outletCode?: string;
    from?: string;
    to?: string;
  }) {
    const where: Prisma.OrderHeaderWhereInput = {
      tenantId: input.tenantId,
      status: { notIn: [OrderStatus.CANCELLED, OrderStatus.FAILED] },
      payments: { some: { status: { in: [PaymentStatus.PAID, PaymentStatus.SETTLED] } } },
    };

    if (input.outletCode) {
      const outlet = await this.prisma.outlet.findFirst({
        where: { code: input.outletCode, tenantId: input.tenantId },
        select: { id: true },
      });
      if (!outlet) throw new NotFoundException(`Outlet ${input.outletCode} not found`);
      where.outletId = outlet.id;
    }

    const from = this.parseDate(input.from, "from");
    const to = this.parseDate(input.to, "to", true);
    if (from || to) {
      where.placedAt = { gte: from, lte: to };
    }

    const orders = await this.prisma.orderHeader.findMany({ where, include: REPORT_INCLUDE });
    return this.summarize(orders);
  }

  private summarize(orders: ReportOrder[]) {
    const byChannel: Record<string, { count: number; revenue: number }> = {};
    const productMap = new Map<string, { qty: number; revenue: number }>();
    const dayMap = new Map<string, { revenue: number; orders: number }>();
    let grossRevenue = 0;
    let tax = 0;
    let deliveryFees = 0;
    let cashTotal = 0;
    let nonCashTotal = 0;
    let itemCount = 0;

    for (const order of orders) {
      const subtotal = Number(order.subtotal);
      const orderTax = Number(order.taxTotal);
      const fee = Number(order.deliveryFee);
      const total = Number(order.grandTotal);
      grossRevenue += subtotal;
      tax += orderTax;
      deliveryFees += fee;

      const method = order.payments[order.payments.length - 1]?.method ?? "CASH";
      if (method === "CASH") cashTotal += total;
      else nonCashTotal += total;

      const channel = (byChannel[order.channel] ??= { count: 0, revenue: 0 });
      channel.count += 1;
      channel.revenue += subtotal;

      const day = order.placedAt.toISOString().slice(0, 10);
      const dayEntry = dayMap.get(day) ?? { revenue: 0, orders: 0 };
      dayEntry.revenue += subtotal;
      dayEntry.orders += 1;
      dayMap.set(day, dayEntry);

      for (const line of order.lines) {
        itemCount += line.qty;
        const name = line.variant.product.name;
        const current = productMap.get(name) ?? { qty: 0, revenue: 0 };
        current.qty += line.qty;
        current.revenue += Number(line.lineTotal);
        productMap.set(name, current);
      }
    }

    return {
      orderCount: orders.length,
      itemCount,
      grossRevenue,
      tax,
      deliveryFees,
      averageTicket: orders.length === 0 ? 0 : Math.round((grossRevenue + tax + deliveryFees) / orders.length),
      cashTotal,
      nonCashTotal,
      byChannel,
      byProduct: [...productMap.entries()]
        .map(([name, value]) => ({ name, ...value }))
        .sort((a, b) => b.revenue - a.revenue),
      byDay: [...dayMap.entries()]
        .map(([date, value]) => ({ date, ...value }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  }
}
