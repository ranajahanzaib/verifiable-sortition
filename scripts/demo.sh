#!/usr/bin/env bash
set -euo pipefail
port="${LOCAL_RPC_PORT:-8545}"
node scripts/free-port.mjs "$port" >/dev/null
export LOCAL_RPC_URL="http://127.0.0.1:$port"
export VITE_LOCAL_RPC="$LOCAL_RPC_URL"
anvil --host 127.0.0.1 --port "$port" --silent > /tmp/verifiable-sortition-anvil.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 0.3
kill -0 "$pid" || { echo 'Anvil failed to start' >&2; exit 1; }
for _ in $(seq 1 50); do
  if curl -fsS "$LOCAL_RPC_URL" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' >/dev/null; then break; fi
  sleep 0.2
done
kill -0 "$pid" || { echo 'Anvil failed to start; check port availability' >&2; exit 1; }
forge build --root contracts
node scripts/abi.mjs
pnpm exec tsx scripts/seed.ts
export VITE_LOCAL_REGISTRY="$(node -p "require('./deployments/local/registry.json').address")"
pnpm dev
