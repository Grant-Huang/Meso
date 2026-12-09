#!/bin/sh
# Vercel install: pin pnpm@10 via standalone binary, skip package prepare scripts.
# @meso.ai/ui's prepare rebuilds the library during install; stacking that with
# buildCommand was blowing the Preview memory budget. Dist is committed in-repo;
# buildCommand rebuilds types/ui explicitly afterward.
set -e
mkdir -p "$HOME/bin"
curl -fsSL https://github.com/pnpm/pnpm/releases/download/v10.33.0/pnpm-linux-x64 -o "$HOME/bin/pnpm"
chmod +x "$HOME/bin/pnpm"
export PATH="$HOME/bin:$PATH"
pnpm --version
COREPACK_ENABLE_STRICT=0 pnpm install --frozen-lockfile --ignore-scripts
# esbuild needs its postinstall binary fetch even when other scripts are skipped
COREPACK_ENABLE_STRICT=0 pnpm rebuild esbuild
