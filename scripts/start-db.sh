#!/usr/bin/env bash
set -euo pipefail
cd /workspace/dental-x
python3 scripts/prepare-local-db.py
if [ ! -f /workspace/.dental-local/db.env ]; then
  echo 'Local DB credentials not created: existing configuration preserved. Use your configured DATABASE_URL.'
  exit 0
fi
local_docker() { env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock "$@"; }
if local_docker container inspect dental-x-db >/dev/null 2>&1; then
  local_docker start dental-x-db >/dev/null
else
  mkdir -p /workspace/.dental-db
  local_docker run -d --name dental-x-db --env-file /workspace/.dental-local/db.env -p 127.0.0.1:13306:3306 --mount type=bind,src=/workspace/.dental-db,dst=/var/lib/mysql mariadb@sha256:c4124d1afa875e47f2892edf26b482fa54f796e2f342d3717a04ca091a22a9bd >/dev/null
fi
for attempt in {1..30}; do
  if local_docker exec dental-x-db healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then
    node --env-file-if-exists=.env.local node_modules/drizzle-kit/bin.cjs migrate
    exit 0
  fi
  sleep 1
done
echo 'Local database did not become ready in 30 seconds.' >&2
exit 1
