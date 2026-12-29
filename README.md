# Verifiable Sortition

A permissionless civic workspace for selecting panels from a frozen roster. Participants commit to private secrets, reveal them, and anyone can reproduce the resulting selection.

![Local Anvil workspace showing round activity and participation](docs/screenshots/overview.png)

## Workspace gallery

The screenshots show a local Anvil deployment populated with development rounds.
No public testnet transactions are represented.

| Round explorer                                                                 | Round workspace                                                                                  |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| [![Filtered rounds](docs/screenshots/rounds.png)](docs/screenshots/rounds.png) | [![Finalized round](docs/screenshots/round-workspace.png)](docs/screenshots/round-workspace.png) |

[Inspect the proof explorer screenshot](docs/screenshots/proof-explorer.png)

**Verifiability does not guarantee unbiased randomness.** A last revealer can choose to withhold a secret after comparing outcomes. Creators control roster membership, and addresses do not establish unique humans. This protocol alone is unsuitable for high stakes public elections. See [fairness limitations](docs/fairness-limitations.md).

## Run locally

Install Node 22, pnpm 12.30.1 and Foundry 1.11.0. Solidity 0.8.39 is pinned in Foundry configuration. See [toolchain](docs/toolchain.md).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The default workspace contains explicitly synthetic educational fixtures. For a real local blockchain:

```sh
pnpm demo
```

This starts Anvil on port 8545, deploys the registry, seeds six rounds and opens the Vite server on port 3000 when available. Set LOCAL_RPC_PORT to change the Anvil port. The terminal prints the actual frontend URL. Stop with Ctrl-C. Use an injected wallet connected to the local chain to participate. Anvil development accounts are public test accounts.

Run `pnpm walkthrough` for an automated, step-by-step local round. It starts a disposable Anvil instance on an available port, creates a round, commits, reveals, finalizes and independently verifies the result. Set WALKTHROUGH_RPC_PORT to choose a port. The example includes one withheld reveal.

## Complete a round

1. Configure the registry and network in Settings, then connect an eligible wallet.
2. Create a round with a sorted roster, seat count, reveal threshold and phase durations. Review the fairness disclosure and submit.
3. On the round page, generate a secret, export the **private recovery file**, acknowledge the risk of losing it and submit the commitment.
4. During reveal, import the recovery file or enter the secret. Revealing publishes it. Other eligible participants repeat this process.
5. After the deadline anyone can finalize. Insufficient reveals permanently fail the round.
6. Inspect and export the public proof. Open Verify proof to recompute it without a wallet. On-chain verification additionally compares a pinned canonical block through the configured RPC.

The protocol holds no funds, charges no fees and uses no tokens, external randomness oracle, privileged administrator or upgrade mechanism. Normal network gas costs apply.

## Protocol and evidence

```mermaid
flowchart LR
  R[Frozen roster] --> C[Commitments] --> V[Reveals]
  V --> S[Ordered entropy seed] --> P[Sample without replacement]
  P --> Q[Public proof] --> T[Independent verifier]
```

Offline verification proves mathematical consistency only. On-chain verification depends on the RPC and block confirmation. Every eligible address remains selectable even if it did not participate.

## Commands

```sh
pnpm build
pnpm lint
pnpm test
pnpm test:contracts
pnpm test:invariant
pnpm test:verification
pnpm test:e2e
pnpm walkthrough
pnpm abi
```

Browser tests require Chromium (`pnpm exec playwright install chromium`) and Anvil. Tests start an isolated local chain on an available port. Set E2E_RPC_PORT to choose a port. See [deployment](docs/deployment.md) for Sepolia and Base Sepolia simulation and broadcasting. Mainnet is not supported.

## Documentation

[Architecture](docs/architecture.md) · [Protocol](docs/protocol-specification.md) · [Cryptography](docs/cryptographic-design.md) · [Proof format](docs/proof-format.md) · [Vectors](docs/test-vectors.md) · [Threat model](docs/threat-model.md) · [Gas](docs/gas-benchmarks.md)

Static output is in `apps/web/dist`. Cloudflare Pages can build with `pnpm build` and publish that directory. Configure SPA fallback for deep links. No backend or database is required.

## Community

See [contributing](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md)
and the [security policy](SECURITY.md).

## License & Custom Work

[![Hire me](https://img.shields.io/badge/Open%20to%20work-work%40withrana.com-brightgreen)](mailto:work@withrana.com) [![LinkedIn](https://img.shields.io/badge/LinkedIn-workwithrana-0A66C2?style=flat&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/workwithrana)
[![Upwork](https://img.shields.io/badge/Upwork-Hire%20Me-14A800?style=flat&logo=upwork&logoColor=white)](https://www.upwork.com/freelancers/~01bbcf6edb91a8df5f)
[![Contra](https://img.shields.io/badge/Contra-Hire%20Me-000000?style=flat)](https://contra.com/ranajahanzaib/)

**License:** MIT, see [LICENSE](LICENSE). Free for personal, academic, and commercial use. Vendored dependency licenses are included with their source.

**Author:** Rana Jahanzaib

**Need this built for your stack?** Email me what you’re working on: work@withrana.com
