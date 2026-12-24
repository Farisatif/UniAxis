#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/uniaxis}"
BRANCH="${BRANCH:-main}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"

echo "[1/5] Pulling latest approved code from branch: ${BRANCH}"
cd "${APP_DIR}"
git fetch origin "${BRANCH}"
git checkout "${BRANCH}"
git pull --ff-only origin "${BRANCH}"

echo "[2/5] Installing production dependencies only"
npm ci --omit=dev

echo "[3/5] Verifying required production environment variables"
: "${DATABASE_URL:?Missing DATABASE_URL in production environment}"
: "${AUTH_SECRET:?Missing AUTH_SECRET in production environment}"

echo "[4/5] Building and reloading service via PM2"
npm run build
pm2 reload infra/backend/ecosystem.config.cjs --env production || pm2 start infra/backend/ecosystem.config.cjs --env production
pm2 save

echo "[5/5] Running health check against ${HEALTH_URL}"
curl -fsS --max-time 10 "${HEALTH_URL}"
echo ""
echo "Backend deployment and health check succeeded."