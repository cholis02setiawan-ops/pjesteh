# Build context is the repository root.
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY packages/money/package.json packages/money/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
RUN pnpm --filter @esteh/api build

FROM base AS runner
ENV NODE_ENV=production
# pnpm keeps per-workspace node_modules with symlinks into the root store, so
# both directories are required at runtime.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
# Prisma schema/migrations and the db package tooling for `migrate`/`seed`.
COPY --from=builder /app/packages/db ./packages/db
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]
