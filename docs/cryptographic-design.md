# Cryptographic design

Commitments bind the secret to the chain, registry, round, participant and configuration. Use 32 bytes from the browser CSPRNG. Never share the recovery file. The application checks public state and the commitment locally before sending a reveal to the wallet with an explicit gas limit. Wallets may independently simulate transactions through their own RPC. Broadcasting reveals the secret publicly. Reveal only after the commit phase closes.

The ordered accumulator removes dependence on transaction order. Rejection sampling removes modulo bias conditional on uniformly distributed hash draws. It does not make the seed unbiased. Eight attempts bound work; exhaustion reverts finalization rather than substituting entropy. See the exact encodings in [the specification](protocol-specification.md).
