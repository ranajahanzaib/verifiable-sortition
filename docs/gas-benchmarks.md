# Gas measurements

Measured on Anvil with Solidity 0.8.39, Cancun, optimizer 200, via IR. Each operation used a separate transaction. The roster contained 128 addresses, all 128 revealed, and the panel contained 32 seats.

| Transaction             |      Gas used |
| ----------------------- | ------------: |
| Create round, hash only |     5,987,544 |
| Commit                  | 61,347–61,359 |
| Reveal                  |        65,433 |
| Finalize                |     1,773,762 |

These are receipt gas measurements from [the benchmark](gas-benchmark.json), not a guarantee for future forks or metadata sizes. The metadata wrapper costs additional storage. Confirm against target network gas limits before deployment.

Reproduce with a fresh local Anvil:

```sh
anvil --accounts 130
# In another terminal:
pnpm abi
pnpm exec tsx scripts/benchmark.ts
```

The separate Foundry maximum test measures gas in a warmed test context; receipt measurements above are the better transaction estimate.
