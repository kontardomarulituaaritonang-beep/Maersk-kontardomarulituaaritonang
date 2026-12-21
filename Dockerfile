# Dockerfile — run Next.js (web) + Python FastAPI (AI) in one container,
# so Delay Prediction works online on Railway.
# Base with both Node and Python.
# rebuild-cache 2026-12-21 (force clean build; next-env.d.ts is now committed)

FROM python:3.11-slim AS builder

# ---- System ----
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

# ---- Node (needed to run Next.js) ----
ENV NODE_VERSION=20
RUN curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - \
  && apt-get install -y nodejs \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ---- Python deps (AI service) ----
COPY ai/requirements.txt ./ai/requirements.txt
RUN pip install --no-cache-dir -r ai/requirements.txt

# ---- Node deps + prisma client ----
COPY package.json package-lock.json ./
RUN npm install

# ---- Source ----
COPY prisma ./prisma
COPY ai ./ai
COPY src ./src
COPY public ./public
COPY scripts ./scripts
COPY next.config.js tsconfig.json tailwind.config.ts postcss.config.js ./

# Build Next.js (prisma client must be generated before build).
# A placeholder DATABASE_URL makes `prisma generate` succeed here —
# Railway injects the real value as an env var only at runtime.
ENV DATABASE_URL="postgresql://user:pass@localhost:5432/db"
RUN npx prisma generate && npm run build

# ---- Runtime stage ----
FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

ENV NODE_VERSION=20
RUN curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - \
  && apt-get install -y nodejs && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production

# Copy built app + node_modules
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/ai ./ai
COPY --from=builder /app/src ./src
COPY --from=builder /app/public ./public
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.js ./next.config.js
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/next-env.d.ts ./next-env.d.ts

# Re-generate Prisma client against the production database URL provider (needed at runtime)
ENV DATABASE_URL="postgresql://user:pass@localhost:5432/db"
RUN npx prisma generate

EXPOSE 3000
CMD ["bash", "/app/scripts/start.sh"]