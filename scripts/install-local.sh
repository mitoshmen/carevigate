#!/usr/bin/env bash
set -euo pipefail
# ZIP-derived project is retained here. Use existing checkouts, not worktrees.
cd /workspace/dental-x
mkdir -p /workspace/.venvs /workspace/.cache/pip /workspace/.config/ultralytics
if [ ! -x /workspace/.venvs/dental-ai/bin/python ]; then python3 -m venv /workspace/.venvs/dental-ai; fi
/workspace/.venvs/dental-ai/bin/python -m pip install --cache-dir /workspace/.cache/pip torch==2.15.0+cpu torchvision==0.29.2+cpu --index-url https://download.pytorch.org/whl/cpu
/workspace/.venvs/dental-ai/bin/python -m pip install --cache-dir /workspace/.cache/pip -r inference/environment.lock.txt
npm install --prefix /workspace/dental-tools pnpm@10.18.0
CI=true /workspace/dental-tools/node_modules/.bin/pnpm install --frozen-lockfile --store-dir /workspace/.pnpm-store-v10 --child-concurrency=2
bash scripts/start-db.sh
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run
node scripts/export-html.mjs
node scripts/build-demo.mjs
node node_modules/vite/bin/vite.js build
node_modules/.bin/esbuild server/_core/index.ts --platform=node --packages=external --bundle --format=esm --outdir=dist
YOLO_CONFIG_DIR=/workspace/.config/ultralytics /workspace/.venvs/dental-ai/bin/python -m unittest discover -s inference/tests -v
