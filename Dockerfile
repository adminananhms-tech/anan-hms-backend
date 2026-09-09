# ==============================================================================
# Multi-Stage Production Dockerfile for Clinic Management SaaS Backend (NestJS)
# ==============================================================================

FROM node:20-alpine AS builder

WORKDIR /app

# Install build dependencies for bcrypt and native modules
RUN apk add --no-cache python3 make g++ libc6-compat openssl

# Copy root workspace configurations
COPY package.json package-lock.json tsconfig.json tsconfig.tsbuildinfo* ./
COPY backend ./backend

# Install all workspace dependencies
RUN npm ci

# Generate Prisma Client for PostgreSQL
WORKDIR /app/backend
RUN npx prisma generate

# Build backend
RUN npm run build

# ==============================================================================
# Production Runner Stage
# ==============================================================================
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

RUN apk add --no-cache openssl curl

# Copy build artifacts and dependencies
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/prisma ./backend/prisma
COPY --from=builder /app/backend/package.json ./backend/package.json

EXPOSE 4000

WORKDIR /app/backend

# Healthcheck
HEALTHCHECK --interval=10s --timeout=5s --retries=5 --start-period=15s \
  CMD curl -f http://localhost:4000/api/health || exit 1

CMD ["node", "dist/main.js"]
