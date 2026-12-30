#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export COPYFILE_DISABLE=1
mkdir -p .artifacts
# Explicit paths keep local credentials, personal files and database dumps out.
tar -czf .artifacts/roletrail-personal.tar.gz \
  --exclude='*.test.ts' --exclude='*.test.tsx' --exclude='.DS_Store' \
  --exclude='.env*' --exclude='*.pdf' --exclude='*.dump' \
  .dockerignore package.json package-lock.json compose.personal.yaml \
  packages/telemetry/{index.js,index.d.ts,package.json} infra/monitoring docs/monitoring.md \
  infra/personal.sh infra/schema.sql infra/runtime-role.sql docs/personal.md \
  services/{ai,api}/{Dockerfile,package.json,tsconfig*.json,src} services/ai/prompts \
  web/{package.json,index.html,tsconfig.json,vite.config.ts,src,roletrail/index.html,roletrail/main.ts}
