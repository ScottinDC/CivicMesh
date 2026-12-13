#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(process.versions.node.split(".")[0]==="24"?0:1)'; then
  echo 'Install Node.js 24 before starting the local pilot.'
  exit 1
fi
command -v openssl >/dev/null || { echo 'OpenSSL is required.'; exit 1; }
if [ ! -d node_modules/zod ]; then
  npm ci --ignore-scripts
fi
exec node scripts/food-pair.js "$@"
