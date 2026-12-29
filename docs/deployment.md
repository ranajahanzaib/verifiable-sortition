# Deployment

Install the pinned Foundry release and dependencies. Set SEPOLIA_RPC_URL or BASE_SEPOLIA_RPC_URL and DEPLOYER_PRIVATE_KEY in the shell. Run `pnpm deploy:sepolia` or `pnpm deploy:base-sepolia` for simulation. Set BROADCAST_TESTNET=yes to broadcast after simulation. The script rejects other chain IDs and mismatched RPCs. Set EXPLORER_API_KEY for source verification. The artifact records the receipt, runtime bytecode hash and Git revision.

Keep credentials in a secure local environment or secret manager. Never commit
private keys, authenticated RPC URLs or explorer API keys. Use a dedicated
testnet account and review the simulation before broadcasting.

Configure the resulting address in the workspace Settings page. No public deployment is provided by default. Protocol transactions incur ordinary gas fees; the contract does not custody funds or collect fees.
