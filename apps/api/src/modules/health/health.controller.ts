import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { Public } from "../../common/public.decorator";

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check() {
    const database = await this.prisma.ping();
    const payload = {
      status: database ? "ok" : "degraded",
      database: database ? "up" : "down",
      service: "esteh-api",
      timestamp: new Date().toISOString(),
    };
    if (!database) {
      // A 200 response with database=down would let orchestrators route
      // traffic to an instance that cannot serve requests.
      throw new ServiceUnavailableException(payload);
    }
    return payload;
  }
}
