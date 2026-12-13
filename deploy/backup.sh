#!/usr/bin/env bash
# Daily backup of the TiTech HR site (database + files) to S3. Installed on the server as /opt/titechhr/backup.sh and run by cron at 02:30.
set -euo pipefail
SITE="${SITE:-13-62-84-18.sslip.io}"; BUCKET="${BUCKET:-titechhr-backup-018071864882}"
cd /opt/titechhr
COMPOSE="docker compose -p titechhr -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.redis.yaml -f compose.override.yml --env-file .env"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
$COMPOSE exec -T backend bench --site "$SITE" backup --with-files >/dev/null
FILES="$($COMPOSE exec -T backend bash -c "cd sites/$SITE/private/backups && ls -t | head -4" | tr -d '\r' | tr '\n' ' ')"
$COMPOSE exec -T backend bash -c "cd sites/$SITE/private/backups && tar cf - $FILES" | aws s3 cp - "s3://$BUCKET/$SITE/$TS.tar" --region eu-north-1 --only-show-errors
$COMPOSE exec -T backend bash -c "find sites/$SITE/private/backups -type f -mtime +7 -delete" || true
echo "$(date -u +%FT%TZ) backup ok $TS"
