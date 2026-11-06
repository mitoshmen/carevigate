#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/migrate-production.mjs
mkdir -p /tmp/dental-x
python_bin="${DENTAL_PYTHON:-python3}"
PORT=8081 "$python_bin" inference/app.py &
inference_pid=$!
web_pid=''
cleanup() {
  trap - EXIT INT TERM
  kill "$inference_pid" ${web_pid:+"$web_pid"} 2>/dev/null || true
  wait "$inference_pid" ${web_pid:+"$web_pid"} 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
# Readiness checks only the local Python service, not paid providers.
for attempt in {1..30}; do
  if "$python_bin" -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8081/health',timeout=1)" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$inference_pid" 2>/dev/null; then echo 'Python service failed to start.' >&2; exit 1; fi
  if [ "$attempt" = 30 ]; then echo 'Python service startup timed out.' >&2; exit 1; fi
  sleep 1
done
node dist/index.js &
web_pid=$!
set +e
wait -n "$inference_pid" "$web_pid"
status=$?
set -e
# A healthy web service must keep both processes running.
if [ "$status" -eq 0 ]; then exit 1; else exit "$status"; fi
