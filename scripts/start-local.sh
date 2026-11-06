#!/usr/bin/env bash
set -euo pipefail
cd /workspace/dental-x
bash scripts/start-db.sh
export NODE_ENV=development
export NODE_USE_ENV_PROXY=1
export YOLO_CONFIG_DIR=/workspace/.config/ultralytics
PORT=8081 /workspace/.venvs/dental-ai/bin/python inference/app.py &
inference_pid=$!
trap 'kill "$inference_pid" 2>/dev/null || true' EXIT INT TERM
node --env-file-if-exists=.env.local node_modules/tsx/dist/cli.mjs watch server/_core/index.ts &
web_pid=$!
trap 'kill "$inference_pid" "$web_pid" 2>/dev/null || true' EXIT INT TERM
wait -n "$inference_pid" "$web_pid"
