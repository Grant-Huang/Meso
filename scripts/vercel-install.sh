#!/bin/sh
# Bootstrap pnpm@10 for Vercel, then install without package prepare scripts.
# Skipping prepare avoids stacking @meso.ai/ui's build on top of buildCommand.
set -e

export PATH="$HOME/bin:$PATH"
mkdir -p "$HOME/bin"

if ! (command -v pnpm >/dev/null && [ "$(pnpm --version 2>/dev/null)" = "10.33.0" ]); then
  if command -v corepack >/dev/null 2>&1; then
    corepack enable
    corepack prepare pnpm@10.33.0 --activate
  fi
fi

if ! (command -v pnpm >/dev/null && [ "$(pnpm --version 2>/dev/null)" = "10.33.0" ]); then
  # Prefer npm registry / jsDelivr over GitHub Releases (Vercel egress to GitHub can fail)
  curl -fsSL "https://cdn.jsdelivr.net/npm/pnpm@10.33.0/bin/pnpm.cjs" -o "$HOME/bin/pnpm.cjs"
  printf '#!/bin/sh\nexec node "$HOME/bin/pnpm.cjs" "$@"\n' > "$HOME/bin/pnpm"
  chmod +x "$HOME/bin/pnpm"
fi

pnpm --version
COREPACK_ENABLE_STRICT=0 pnpm install --frozen-lockfile --ignore-scripts
COREPACK_ENABLE_STRICT=0 pnpm rebuild esbuild
