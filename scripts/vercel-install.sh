#!/bin/sh
# Bootstrap pnpm@10 for Vercel, then install without package prepare scripts.
# (Skipping prepare avoids double-building @meso.ai/ui during install + buildCommand.)
set -e
mkdir -p "$HOME/bin"
export PATH="$HOME/bin:$PATH"

if curl -fsSL https://github.com/pnpm/pnpm/releases/download/v10.33.0/pnpm-linux-x64 -o "$HOME/bin/pnpm"; then
  chmod +x "$HOME/bin/pnpm"
elif command -v corepack >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@10.33.0 --activate
else
  NPM_CONFIG_PREFIX="$HOME" npm install -g pnpm@10.33.0
fi

pnpm --version
COREPACK_ENABLE_STRICT=0 pnpm install --frozen-lockfile --ignore-scripts
COREPACK_ENABLE_STRICT=0 pnpm rebuild esbuild
