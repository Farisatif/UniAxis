#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# UniAxis Production Hosting Provisioning & Hardening Script
# Target OS: Ubuntu 24.04 LTS | Environment: production (isolated)
# Scope: OS setup, timezone, resource limits, Nginx HTTP:80, SSH & UFW hardening
# Out of Scope (Phase 6): App deployment, DB setup, Domain/SSL, Backups
# ==============================================================================

APP_ENV="production"
TIMEZONE="Asia/Aden"
ADMIN_USER="uniaxis-admin"
DEPLOY_USER="uniaxis-deploy"
SECRETS_DIR="/etc/uniaxis"
SECRETS_FILE="${SECRETS_DIR}/secrets.env"

echo "[1/6] Verifying isolated production environment (${APP_ENV})..."
if [[ "${APP_ENV}" != "production" ]]; then
  echo "ERROR: This script must only run for isolated production environment." >&2
  exit 1
fi

echo "[2/6] Applying OS security updates & unattended-upgrades..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y --no-install-recommends \
  curl ca-certificates gnupg ufw fail2ban nginx unattended-upgrades jq

dpkg-reconfigure -f noninteractive unattended-upgrades

echo "[3/6] Setting university timezone (${TIMEZONE})..."
timedatectl set-timezone "${TIMEZONE}"

echo "[4/6] Configuring system memory & file descriptor limits..."
cat >/etc/sysctl.d/99-uniaxis-hosting.conf <<'EOF'
vm.swappiness=10
net.core.somaxconn=4096
net.ipv4.tcp_syncookies=1
EOF
sysctl --system >/dev/null

cat >/etc/security/limits.d/99-uniaxis.conf <<'EOF'
* soft nofile 65535
* hard nofile 65535
EOF

echo "[5/6] Hardening administrative access (SSH keys only) & UFW firewall..."
for usr in "${ADMIN_USER}" "${DEPLOY_USER}"; do
  if ! id "${usr}" >/dev/null 2>&1; then
    useradd -m -s /bin/bash "${usr}"
  fi
  install -d -m 700 -o "${usr}" -g "${usr}" "/home/${usr}/.ssh"
  touch "/home/${usr}/.ssh/authorized_keys"
  chown "${usr}:${usr}" "/home/${usr}/.ssh/authorized_keys"
  chmod 600 "/home/${usr}/.ssh/authorized_keys"
done

usermod -aG sudo "${ADMIN_USER}"
if id "ubuntu" >/dev/null 2>&1; then
  passwd -l ubuntu || true
fi

cat >/etc/ssh/sshd_config.d/99-uniaxis-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
ChallengeResponseAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
AllowUsers uniaxis-admin uniaxis-deploy
EOF
sshd -t && systemctl reload ssh

# Firewall: close all unnecessary ports; allow SSH (22) and HTTP (80) only
# Port 443 (HTTPS) and DB ports remain closed until Domain/DB tasks
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment "Admin SSH (Key-only)"
ufw allow 80/tcp comment "Nginx Primary HTTP Web Entry"
ufw --force enable

# Secure secrets directory outside repository
install -d -m 700 -o root -g root "${SECRETS_DIR}"
if [[ ! -f "${SECRETS_FILE}" ]]; then
  cp "$(dirname "$0")/secrets-vault.template.env" "${SECRETS_FILE}"
  chmod 600 "${SECRETS_FILE}"
fi

# Configure Nginx base HTTP server (no domain/SSL per Phase 6)
cp "$(dirname "$0")/nginx-uniaxis.conf" /etc/nginx/sites-available/uniaxis.conf
rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/uniaxis.conf /etc/nginx/sites-enabled/uniaxis.conf
nginx -t && systemctl enable --now nginx

# Register systemd unit template (disabled until app deployment task)
cp "$(dirname "$0")/uniaxis-web.service" /etc/systemd/system/uniaxis-web.service
systemctl daemon-reload

echo "[6/6] Running initial readiness checks (boot, network, disk space & I/O)..."
systemctl is-active --quiet nginx
curl -fsS http://127.0.0.1:80/_hosting_ready >/dev/null
df -h /
dd if=/dev/zero of=/tmp/uniaxis_io_probe bs=64M count=4 oflag=dsync 2>&1 | tail -n 1
rm -f /tmp/uniaxis_io_probe

echo "PROVISIONING_AND_READINESS_OK"