#!/usr/bin/env bash
set -euo pipefail
export E2E_RPC_PORT="$(node scripts/free-port.mjs "${E2E_RPC_PORT:-}")"
export LOCAL_RPC_URL="http://127.0.0.1:$E2E_RPC_PORT"
anvil --host 127.0.0.1 --port "$E2E_RPC_PORT" --silent &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 0.3
kill -0 "$pid" || { echo 'Anvil failed to start' >&2; exit 1; }
for _ in $(seq 1 50); do
  if curl -fsS "$LOCAL_RPC_URL" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' >/dev/null 2>&1; then break; fi
  sleep 0.2
done
kill -0 "$pid"
forge build --root contracts
node scripts/abi.mjs
pnpm exec tsx scripts/seed.ts
export VITE_LOCAL_REGISTRY="$(node -p "require('./deployments/local/registry.json').address")"
export VITE_LOCAL_RPC="$LOCAL_RPC_URL"
pnpm exec vite apps/web --host 127.0.0.1 --port 4318 --strictPort --bypass-lock
