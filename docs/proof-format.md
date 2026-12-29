# Proof format V1

A public JSON proof contains schemaVersion and algorithmVersion (both 1), config, configHash, roster, participants, seed, panel, block and transactions. Config uses decimal strings for chain ID, round ID and timestamps; addresses and bytes32 values use 0x hex. Participants appear in roster order with nullable commitment and secret fields. Block contains number and hash or is null for offline fixtures. Transaction hashes are optional evidence and are not trusted by the mathematical verifier.

Offline verification checks internal consistency only. On-chain verification compares the complete ordered participant state and configuration at the specified block, checks its canonical hash, and requires 12 subsequent blocks. It relies on the selected RPC. Private recovery files use a different structure and must never be shared as proofs.

Export from a live finalized round resolves the finalization block and attaches the round's transaction references, including commitments and reveals. Historical state access and paginated event queries are required from the selected RPC. On-chain verification checks included transaction receipts against the registry and round.
