# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    npm install --global pnpm@10.18.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    CI=1 pnpm install --frozen-lockfile
COPY . .
RUN pnpm check && pnpm build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates libglib2.0-0 libgl1 && rm -rf /var/lib/apt/lists/*
COPY inference/requirements-web.txt /tmp/requirements-web.txt
RUN python3 -m venv /opt/venv
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export PIP_CERT=/run/secrets/proxy_ca; fi; \
    /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements-web.txt
ARG INSTALL_XRAY=false
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export PIP_CERT=/run/secrets/proxy_ca; fi; \
    if [ "$INSTALL_XRAY" = true ]; then \
      /opt/venv/bin/pip install --no-cache-dir torch==2.15.0+cpu torchvision==0.29.2+cpu --index-url https://download.pytorch.org/whl/cpu && \
      /opt/venv/bin/pip install --no-cache-dir ultralytics==8.4.199; \
    fi
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node inference ./inference
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node shared/database-options.mjs ./shared/database-options.mjs
COPY --chown=node:node scripts/migrate-production.mjs scripts/start-render.sh ./scripts/
ENV NODE_ENV=production PORT=10000 DENTAL_PYTHON=/opt/venv/bin/python \
    GEMINI_MODEL=gemini-3.1-flash-lite SOCIAL_AUTH_RETURN_PATH=/demo/ DENTAL_HOME_PATH=/demo/ \
    AI_REPORT_DB=/tmp/dental-x/ai-reports.sqlite3 YOLO_CONFIG_DIR=/tmp/dental-x/yolo PYTHONUNBUFFERED=1
USER node
EXPOSE 10000
CMD ["bash", "scripts/start-render.sh"]
