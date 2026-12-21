#!/usr/bin/env bash
# Pull the newest version from GitHub and restart (players' progress in data/ is kept).
set -euo pipefail
cd /opt/last-one
git pull --ff-only
docker compose -f deploy/docker-compose.yml --env-file deploy/domain.env up -d --build
docker image prune -f >/dev/null
echo "== Updated"
