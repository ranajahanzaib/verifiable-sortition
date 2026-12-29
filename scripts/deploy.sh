#!/usr/bin/env bash
set -euo pipefail
id="${1:?Specify chain ID}"
case "$id" in
  11155111) name=sepolia; rpc="${SEPOLIA_RPC_URL:?Set SEPOLIA_RPC_URL}" ;;
  84532) name=base-sepolia; rpc="${BASE_SEPOLIA_RPC_URL:?Set BASE_SEPOLIA_RPC_URL}" ;;
  *) echo "Unsupported network" >&2; exit 1 ;;
esac
actual=$(cast chain-id --rpc-url "$rpc")
[[ "$actual" == "$id" ]] || { echo "RPC chain mismatch" >&2; exit 1; }
: "${DEPLOYER_PRIVATE_KEY:?Set DEPLOYER_PRIVATE_KEY}"
forge script contracts/script/Deploy.s.sol:Deploy --root contracts --rpc-url "$rpc"
if [[ "${BROADCAST_TESTNET:-}" != yes ]]; then
  echo "Simulation complete. Set BROADCAST_TESTNET=yes to broadcast to $name."
  exit 0
fi
forge script contracts/script/Deploy.s.sol:Deploy --root contracts --rpc-url "$rpc" --broadcast
node scripts/deployment-artifact.mjs "$id" "$name" "$rpc"
if [[ -n "${EXPLORER_API_KEY:-}" ]]; then
  addr=$(node -p "JSON.parse(require('fs').readFileSync('deployments/$name/registry.json')).address")
  forge verify-contract "$addr" src/VerifiableSortition.sol:VerifiableSortition --root contracts --chain "$id" --etherscan-api-key "$EXPLORER_API_KEY" --watch
fi
