import type { UserRole } from "@prisma/client";

export type AuthUser = {
  sub: string;
  username: string;
  role: UserRole;
  tenantId: string;
  outletId: string | null;
};
