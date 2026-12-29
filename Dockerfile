# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
WORKDIR /app

# Stage 1: Build workspace packages (db, web, api)
FROM base AS builder
COPY package.json package-lock.json* ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY packages/db/package.json ./packages/db/package.json
RUN npm ci

COPY tsconfig.base.json ./
COPY packages/db ./packages/db
COPY apps/web ./apps/web
COPY apps/api ./apps/api

RUN npm run build

# Stage 2: Production runtime (single portable container for VPS or Cloud Run)
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY packages/db/package.json ./packages/db/package.json
RUN npm ci --omit=dev --workspace=@setbox/db --workspace=@setbox/api --include-workspace-root

COPY --from=builder /app/packages/db/dist ./packages/db/dist
COPY --from=builder /app/packages/db/drizzle ./packages/db/drizzle
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist

ENV WEB_DIST_DIR=/app/apps/web/dist
USER node
EXPOSE 3000

CMD ["node", "apps/api/dist/index.js"]
