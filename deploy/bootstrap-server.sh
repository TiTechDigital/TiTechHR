#!/usr/bin/env bash
# Runs ONCE ON THE NEW EC2 SERVER for TiTech HR (Ubuntu, as root). First publish only; later updates use deploy.sh.
# Usage:  FRAPPE_DOCKER_REF=<commit> ./bootstrap-server.sh <public-hostname>
# <public-hostname> must be a name Let's Encrypt accepts, e.g. 3-70-0-1.sslip.io (AWS hostnames *.compute.amazonaws.com are REFUSED).
# Ports 80 and 443 must already be open in the security group.
# The admin password is asked on the terminal, or taken from the ADMIN_PW environment variable (never written to Git).
set -euo pipefail
DOMAIN="${1:?usage: bootstrap-server.sh <public-hostname>}"
: "${FRAPPE_DOCKER_REF:?set FRAPPE_DOCKER_REF to the frappe_docker commit used for the TiTechERP image}"
HR_BRANCH="${HR_BRANCH:-main}"
ERP_BRANCH="${ERP_BRANCH:-titecherp-staging}"
if [ -z "${ADMIN_PW:-}" ]; then
  if [ -t 0 ]; then read -rsp "Choose the admin password for the new site: " ADMIN_PW; echo
  else
    # Non-interactive start (for example through SSM): generate it here and keep it only on this server.
    ADMIN_PW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)"
    umask 077; printf '%s\n' "$ADMIN_PW" > /root/titechhr-admin-password
    echo "Admin password generated and saved in /root/titechhr-admin-password (read it through Session Manager, then change it)."
  fi
fi

apt-get update -y
apt-get install -y docker.io docker-compose-v2 docker-buildx git jq curl unzip
systemctl enable --now docker
command -v aws >/dev/null || snap install aws-cli --classic

mkdir -p /opt/titechhr-src
[ -d /opt/titechhr-src/TiTechHR ] || git clone --branch "$HR_BRANCH" https://github.com/TiTechDigital/TiTechHR.git /opt/titechhr-src/TiTechHR
[ -d /opt/titechhr-src/ERPTiTech ] || git clone --branch "$ERP_BRANCH" https://github.com/TiTechDigital/ERPTiTech.git /opt/titechhr-src/ERPTiTech
[ -d /opt/titechhr ] || git clone https://github.com/frappe/frappe_docker.git /opt/titechhr
cd /opt/titechhr
git checkout "$FRAPPE_DOCKER_REF"
cp /opt/titechhr-src/TiTechHR/deploy/{compose.override.yml,Caddyfile,deploy.sh} .

HR_SHA="$(git -C /opt/titechhr-src/TiTechHR rev-parse HEAD)"
ERP_SHA="$(git -C /opt/titechhr-src/ERPTiTech rev-parse HEAD)"
# bench clones with --branch, so apps.json needs branch NAMES (not commit ids); the commit ids go into CACHE_BUST.
jq --arg e "$ERP_BRANCH" --arg h "$HR_BRANCH" '.[0].branch = $e | .[1].branch = $h' /opt/titechhr-src/TiTechHR/deploy/apps.json > /tmp/apps.json
# Same build settings as the TiTechERP image (see ERPTiTech/deploy). Compare before the first build.
docker buildx build --load \
  --build-arg FRAPPE_BRANCH=develop --build-arg PYTHON_VERSION=3.14 --build-arg NODE_VERSION=24 \
  --build-arg CACHE_BUST="${ERP_SHA}${HR_SHA}" --secret id=apps_json,src=/tmp/apps.json \
  -f images/custom/Containerfile -t titechhr:"${HR_SHA::12}" .

DB_PW="$(openssl rand -hex 16)"
cat > .env <<ENV
CUSTOM_IMAGE=titechhr
CUSTOM_TAG=${HR_SHA::12}
PULL_POLICY=never
DB_PASSWORD=$DB_PW
SITE_DOMAIN=$DOMAIN
FRAPPE_SITE_NAME_HEADER=$DOMAIN
ENV
chmod 600 .env

COMPOSE="docker compose -p titechhr -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.redis.yaml -f compose.override.yml --env-file .env"
$COMPOSE up -d
sleep 20
# TiTech HR needs the ERP base app (erpnext) on the same site.
$COMPOSE exec -T backend bench new-site "$DOMAIN" \
  --mariadb-user-host-login-scope='%' \
  --db-root-password "$DB_PW" --admin-password "$ADMIN_PW" \
  --install-app erpnext --install-app hrms --set-default
echo "Waiting for HTTPS (Caddy requests the certificate)..."
for i in $(seq 1 30); do curl -fsS "https://$DOMAIN/api/method/ping" && { echo; echo "LIVE: https://$DOMAIN"; exit 0; }; sleep 6; done
echo "Not reachable yet. Check: docker compose logs caddy"; exit 1
