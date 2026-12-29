# Shared vectors

Run `pnpm exec tsx scripts/vectors.ts` to regenerate the deterministic synthetic fixtures. The Solidity VectorsTest reads the same JSON and checks roster, configuration, commitment, accumulator, seed, draw hashes and panel. Run `pnpm test:verification` and `pnpm test:contracts` to compare implementations. Corrupt proof fixtures must fail verification.
