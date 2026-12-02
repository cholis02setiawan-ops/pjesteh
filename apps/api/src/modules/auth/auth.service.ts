import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import type { AuthUser } from "../../common/auth-user";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(username: string, password: string, tenantSlug?: string) {
    const users = await this.prisma.user.findMany({
      where: {
        username,
        isActive: true,
        ...(tenantSlug ? { tenant: { slug: tenantSlug } } : {}),
      },
      include: { tenant: true, outlet: true },
      take: 2,
    });
    if (users.length === 0) throw new UnauthorizedException("Invalid username or password");
    if (users.length > 1) {
      // Never guess which tenant owns a duplicated username.
      throw new UnauthorizedException("tenantSlug is required for this username");
    }

    const user = users[0];
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new UnauthorizedException("Invalid username or password");

    const payload: AuthUser = {
      sub: user.id,
      username: user.username,
      role: user.role,
      tenantId: user.tenantId,
      outletId: user.outletId,
    };
    const accessToken = await this.jwt.signAsync(payload);
    const expiresIn = this.config.get<string>("JWT_EXPIRES_IN") ?? "8h";

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        tenant: user.tenant.slug,
        outlet: user.outlet?.code ?? null,
      },
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        email: true,
        lastLogin: true,
        tenant: { select: { slug: true, name: true } },
        outlet: { select: { code: true, name: true } },
      },
    });
    if (!user) throw new UnauthorizedException("User no longer exists");
    return user;
  }
}
