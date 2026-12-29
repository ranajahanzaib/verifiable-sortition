#!/usr/bin/env bash
set -euo pipefail
port="$(node scripts/free-port.mjs "${WALKTHROUGH_RPC_PORT:-}")"
export LOCAL_RPC_URL="http://127.0.0.1:$port"
anvil --host 127.0.0.1 --port "$port" --silent &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 0.3
kill -0 "$pid" || { echo 'Anvil failed to start' >&2; exit 1; }
for _ in $(seq 1 50); do
  if curl -fsS "$LOCAL_RPC_URL" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' >/dev/null 2>&1; then break; fi
  sleep 0.2
done
kill -0 "$pid" || { echo 'Anvil failed to start' >&2; exit 1; }
forge build --root contracts
pnpm exec tsx scripts/walkthrough.ts
