import { Injectable } from "@nestjs/common";
import { EventStatus } from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";

@Injectable()
export class SyncService {
  constructor(private readonly prisma: PrismaService) {}

  async status(tenantId: string) {
    const [pending, processed, failed, recent] = await Promise.all([
      this.prisma.domainEvent.count({ where: { tenantId, status: EventStatus.PENDING } }),
      this.prisma.domainEvent.count({ where: { tenantId, status: EventStatus.PROCESSED } }),
      this.prisma.domainEvent.count({ where: { tenantId, status: EventStatus.FAILED } }),
      this.prisma.domainEvent.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          eventType: true,
          status: true,
          retryCount: true,
          processedAt: true,
          createdAt: true,
          orderId: true,
        },
      }),
    ]);

    return {
      pending,
      processed,
      failed,
      recent,
      note: "Domain events are written by the API. No background worker drains them yet; this endpoint only reports and acknowledges.",
    };
  }

  async ack(ids: string[], tenantId: string) {
    const result = await this.prisma.domainEvent.updateMany({
      where: { tenantId, id: { in: ids }, status: EventStatus.PENDING },
      data: { status: EventStatus.PROCESSED, processedAt: new Date() },
    });
    return { acknowledged: result.count };
  }
}
