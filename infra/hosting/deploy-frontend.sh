#!/usr/bin/env bash
set -euo pipefail

# UniAxis Frontend Deployment Script with Backup & Rollback Support
APP_DIR="${APP_DIR:-/var/www/uniaxis}"
BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/uniaxis}"
SERVICE_NAME="${SERVICE_NAME:-uniaxis-web.service}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="${BACKUP_ROOT}/frontend_${TIMESTAMP}"

echo "[1/5] Checking required build artifacts..."
if [ ! -d ".next" ]; then
  echo "ERROR: .next build directory not found. Run npm run build first."
  exit 1
fi

echo "[2/5] Backing up previous release (if present)..."
mkdir -p "${BACKUP_ROOT}"
if [ -d "${APP_DIR}/.next" ]; then
  mkdir -p "${BACKUP_DIR}"
  cp -a "${APP_DIR}/.next" "${BACKUP_DIR}/.next"
  [ -d "${APP_DIR}/public" ] && cp -a "${APP_DIR}/public" "${BACKUP_DIR}/public"
  echo "Backup saved to: ${BACKUP_DIR}"
  ln -sfn "${BACKUP_DIR}" "${BACKUP_ROOT}/latest_backup"
else
  echo "No previous release found at ${APP_DIR}/.next — skipping backup."
fi

echo "[3/5] Deploying new frontend bundle to ${APP_DIR}..."
mkdir -p "${APP_DIR}"
rm -rf "${APP_DIR}/.next"
cp -a ".next" "${APP_DIR}/.next"
cp -a "public" "${APP_DIR}/public"
cp -a "package.json" "${APP_DIR}/package.json"
cp -a "next.config.ts" "${APP_DIR}/next.config.ts"

echo "[4/5] Validating Nginx config & restarting service..."
if command -v nginx >/dev/null 2>&1; then
  nginx -t
  systemctl reload nginx || true
fi

if command -v systemctl >/dev/null 2>&1; then
  systemctl restart "${SERVICE_NAME}" || true
fi

echo "[5/5] Verifying initial readiness..."
curl -fsS http://127.0.0.1/_hosting_ready >/dev/null
echo "Frontend deployment completed successfully."
echo "Rollback command (if needed): cp -a ${BACKUP_ROOT}/latest_backup/.next ${APP_DIR}/ && systemctl restart ${SERVICE_NAME}"
