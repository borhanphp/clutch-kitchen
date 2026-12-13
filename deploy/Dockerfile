# Clutch Kitchen app image. Build from the repository root:
#   docker compose -f deploy/docker-compose.prod.yml build
FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# No database is needed to build; a placeholder keeps Prisma's config happy.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
 && DATABASE_URL="postgresql://build:build@localhost:5432/build" NEXTAUTH_SECRET=build npx next build

# Runs `prisma migrate deploy` (and the platform-user script) with the full toolchain:
#   docker compose -f deploy/docker-compose.prod.yml run --rm migrate
FROM build AS tools
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:22-alpine AS app
WORKDIR /app
RUN apk add --no-cache openssl && addgroup -S app && adduser -S app -G app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/internal/health || exit 1
CMD ["node", "server.js"]
