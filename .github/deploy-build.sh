#!/usr/bin/env bash
# Builds portfolio into ./_deploy for .github/workflows/deploy.yml (same command works locally).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _deploy && mkdir _deploy
npm ci --no-audit --no-fund
npm run build
cp -R dist/. _deploy/
