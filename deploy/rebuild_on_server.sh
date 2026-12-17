#!/usr/bin/env bash
# Rebuild the TiTech HR image on the server and switch to it, safely, in ONE command. Run as root on the server.
# Order: disk check -> backup to S3 -> build -> switch -> migrate -> health check -> automatic rollback of the CODE on failure.
# Usage: ./rebuild_on_server.sh [new-tag]     (the branches come from /opt/titechhr-src, update them with git pull first)
# The database is never restored automatically.
set -euo pipefail
TAG="${1:-$(date -u +%Y%m%d%H%M)}"
SITE="${SITE:-13-62-84-18.sslip.io}"
MIN_GB="${MIN_GB:-15}"
HR_BRANCH="${HR_BRANCH:-main}"; ERP_BRANCH="${ERP_BRANCH:-production}"
cd /opt/titechhr
COMPOSE="docker compose -p titechhr -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.redis.yaml -f compose.override.yml --env-file .env"
SERVICES=(backend frontend queue-short queue-long scheduler websocket)
PREV="$(sed -n 's/^CUSTOM_TAG=//p' .env)"
echo "Running now: titechhr:$PREV   New: titechhr:$TAG"

echo "== 1/6 Disk space =="
avail() { df -BG --output=avail / | tail -1 | tr -dc 0-9; }
if [ "$(avail)" -lt "$MIN_GB" ]; then docker builder prune -af >/dev/null; docker image prune -af >/dev/null; fi
[ "$(avail)" -ge "$MIN_GB" ] || { echo "STOP: only $(avail)G free, need $MIN_GB G. Nothing was changed."; exit 1; }

echo "== 2/6 Backup =="
/opt/titechhr/backup.sh

echo "== 3/6 Build =="
# the checkouts may be detached or on another branch: always compare with the remote branch that gets built
git -C /opt/titechhr-src/TiTechHR fetch -q origin "$HR_BRANCH"; git -C /opt/titechhr-src/ERPTiTech fetch -q origin "$ERP_BRANCH"
HR_SHA="$(git -C /opt/titechhr-src/TiTechHR rev-parse "origin/$HR_BRANCH")"; ERP_SHA="$(git -C /opt/titechhr-src/ERPTiTech rev-parse "origin/$ERP_BRANCH")"
git -C /opt/titechhr-src/TiTechHR show "origin/$HR_BRANCH:deploy/apps.json" > /tmp/apps.src.json
jq --arg e "$ERP_BRANCH" --arg h "$HR_BRANCH" '.[0].branch = $e | .[1].branch = $h' /tmp/apps.src.json > /tmp/apps.json
docker buildx build --load \
  --build-arg FRAPPE_BRANCH=develop --build-arg PYTHON_VERSION=3.14 --build-arg NODE_VERSION=24 \
  --build-arg CACHE_BUST="${ERP_SHA}${HR_SHA}" --secret id=apps_json,src=/tmp/apps.json \
  -f images/custom/Containerfile -t "titechhr:$TAG" . || { echo "STOP: build failed. The running site was not touched."; exit 1; }

rollback() { echo "ROLLING BACK to titechhr:$PREV"; sed -i "s/^CUSTOM_TAG=.*/CUSTOM_TAG=$PREV/" .env
  $COMPOSE up -d --no-deps --pull never "${SERVICES[@]}"; echo "Code rolled back. The database was NOT restored."; }

echo "== 4/6 Switch =="
sed -i "s/^CUSTOM_TAG=.*/CUSTOM_TAG=$TAG/" .env
$COMPOSE up -d --no-deps --pull never "${SERVICES[@]}" || { rollback; exit 1; }
sleep 15

echo "== 5/6 Migrate =="
$COMPOSE exec -T backend bench --site "$SITE" migrate || { rollback; exit 1; }
# Italian and Albanian UI strings are compiled from .po to .mo (not done by migrate)
for L in it sq; do $COMPOSE exec -T backend bench compile-po-to-mo --app hrms --locale "$L" >/dev/null || true; done
$COMPOSE exec -T backend bench --site "$SITE" clear-cache >/dev/null

echo "== 6/6 Health check =="
for i in $(seq 1 20); do
  if curl -fsS "https://$SITE/api/method/ping" | grep -q pong; then echo "HEALTHY. Now running titechhr:$TAG (previous image titechhr:$PREV kept for rollback)."; docker builder prune -f --max-used-space 6gb >/dev/null 2>&1 || true; exit 0; fi
  sleep 6
done
echo "Health check failed."; rollback; exit 1
