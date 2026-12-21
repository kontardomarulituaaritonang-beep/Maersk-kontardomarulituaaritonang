#!/usr/bin/env bash
# Production entrypoint for Railway.
# - Provisions the database schema
# - Seeds demo data (idempotent: only if empty)
# - Starts the Python AI service (FastAPI) in the background
# - Starts the Next.js server in the foreground
set -e

echo "==> Generating Prisma client..."
npx prisma generate

echo "==> Pushing database schema ($DATABASE_PROVIDER)..."
npx prisma db push --skip-generate

echo "==> Seeding demo data (idempotent)..."
node prisma/seed.cjs || echo "  (seed skipped/failed, continuing)"

echo "==> Starting AI service on 127.0.0.1:8001..."
AI_PORT="${AI_PORT:-8001}"
cd ai && (nohup python -m uvicorn api:app --host 127.0.0.1 --port "$AI_PORT" > /tmp/ai.log 2>&1 &) && cd ..

# Wait for the AI service to be ready (up to 30s)
echo "==> Waiting for AI service..."
for i in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:${AI_PORT}/health" > /dev/null 2>&1; then
    echo "AI service is ready."
    break
  fi
  sleep 1
  if [ "$i" = "30" ]; then echo "WARNING: AI service not ready; continuing without it (fallback scoring will be used)."; fi
done

echo "==> Starting Next.js..."
exec node_modules/.bin/next start -p "${PORT:-3000}"