#!/usr/bin/env bash
# Build the bundled compilers the PoC crates include. Needs `pnpm install` at the root and Bun.
set -euo pipefail
cd "$(dirname "$0")/compiler"
bun bundle.ts --out=ferrovue-build.mjs                # one JS file, run by `node`
bun bundle.ts --compile --out=/tmp/poc/ferrovue-build-bun   # standalone Bun binary, for comparison
bun bundle-embed.ts --out=../quickjs/compiler.js      # for QuickJS, with the host's fs and hashes
mkdir -p /tmp/poc && cp ferrovue-build.mjs /tmp/poc/
# The page-protocol test compares with Inertia's own SSR:
mkdir -p /tmp/inertia && (cd /tmp/inertia && [ -d node_modules/@inertiajs/vue3 ] || { npm init -y >/dev/null; npm i --ignore-scripts @inertiajs/vue3@3.11.0 vue@3.5; })
