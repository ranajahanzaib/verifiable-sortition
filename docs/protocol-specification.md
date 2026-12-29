# V1 protocol

All hashes use Keccak-256 over Solidity ABI encoding, never packed encoding. Each domain is the Keccak hash of the UTF-8 string `SORTITION_<NAME>_V1`. Types below are ordered exactly as encoded.

- Roster: H(ROSTER:bytes32, addresses:address[]). Addresses must be strictly increasing and nonzero.
- Config: H(CONFIG:bytes32, chain:uint256, registry:address, id:uint256, creator:address, created:uint64, metadata:bytes32, rosterHash:bytes32, panelSize:uint16, minReveals:uint16, commitDeadline:uint64, revealDeadline:uint64).
- Commitment: H(COMMIT:bytes32, chain:uint256, registry:address, id:uint256, participant:address, configHash:bytes32, secret:bytes32).
- Initialize: H(INIT:bytes32, configHash:bytes32).
- For each revealed participant in roster order: H(REVEAL:bytes32, accumulator:bytes32, participant:address, secret:bytes32).
- Seed: H(SEED:bytes32, accumulator:bytes32, revealCount:uint256).
- Draw at position i: H(DRAW:bytes32, seed:bytes32, i:uint256, retry:uint256). Interpret as unsigned big endian. For bound N = roster length minus i, reject x > 2^256 - 1 - (2^256 mod N). Retry from 0 up to 7; exhaustion reverts. Swap position i with i + (x mod N), then append position i to the panel.

Creation accepts durations of 60 seconds through 30 days each. Commit is open before the first deadline; reveal is open from the first deadline inclusive to the second exclusive. Anyone may finalize at or after the second deadline. Insufficient reveals permanently fail the round. Every roster member remains eligible regardless of participation. A deployment fixes the chain ID at construction; forks changing chain ID require a new deployment.

```mermaid
stateDiagram-v2
  COMMIT --> REVEAL
  REVEAL --> AWAITING_FINALIZATION
  AWAITING_FINALIZATION --> FINALIZED
  AWAITING_FINALIZATION --> FAILED
```

The optional createRoundWithMetadata wrapper stores up to 1024 bytes of public UTF-8 metadata and commits its Keccak hash. Hash-only createRound remains available. Metadata is public and should contain no private information.
