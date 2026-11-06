#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f dist/index.js ]; then
  echo 'Сначала выполните сборку: pnpm build' >&2; exit 1
fi
export NODE_ENV=production
export YOLO_CONFIG_DIR="${YOLO_CONFIG_DIR:-/workspace/.config/ultralytics}"
python_bin="${DENTAL_PYTHON:-/workspace/.venvs/dental-ai/bin/python}"
PORT=8081 "$python_bin" inference/app.py &
inference_pid=$!
cleanup() { kill "$inference_pid" "${web_pid:-}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM
node --env-file-if-exists=.env.local dist/index.js &
web_pid=$!
wait -n "$inference_pid" "$web_pid"
