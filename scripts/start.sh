#!/usr/bin/env bash
# Production entrypoint for Railway.
# Strategy: be resilient — never fail the whole start because of DB/AI issues.
# Next.js ALWAYS starts last, so the web app is reachable even if the
# database is not yet ready or the AI service failed to boot.
#
# Note: no `set -e` on purpose — we want every optional step to be non-fatal.

echo "==> [1/4] Generating Prisma client..."
npx prisma generate || echo "  (prisma generate failed — continuing)"

echo "==> [2/4] Applying database schema (prisma db push)…"
npx prisma db push --skip-generate || echo "  (db push failed — Web will start anyway, data features may be limited)"

echo "==> [3/4] Seeding demo data (idempotent)…"
node prisma/seed.cjs || echo "  (seed failed — continuing; accounts may be missing)"

echo "==> [3b] Starting AI service on 127.0.0.1:8001…"
AI_PORT="${AI_PORT:-8001}"
(
  cd ai
  nohup python -m uvicorn api:app --host 127.0.0.1 --port "$AI_PORT" > /tmp/ai.log 2>&1 &
) || echo "  (AI start command failed — continuing without it)"
# Detached subshell already backgrounds uvicorn; give it a moment.
sleep 2

echo "==> Waiting for AI service (max 25s)…"
for i in $(seq 1 25); do
  if curl -sf "http://127.0.0.1:${AI_PORT}/health" > /dev/null 2>&1; then
    echo "  AI service is ready."
    break
  fi
  if [ "$i" = "25" ]; then
    echo "  WARNING: AI not ready within 25s. Continuing (fallback scoring used until it is)."
  fi
  sleep 1
done

echo "==> [4/4] Starting Next.js…"
PORT="${PORT:-3000}"
echo "  using WEB_PORT=$PORT"
exec node_modules/.bin/next start -p "$PORT"